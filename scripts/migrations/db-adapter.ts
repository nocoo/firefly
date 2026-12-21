import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

export function splitSqlStatements(sql: string): string[] {
  const stmts: string[] = [];
  let cur = "";
  for (let i = 0; i < sql.length;) {
    const ch = sql[i];
    if (ch === "-" && sql[i + 1] === "-") {
      const eol = sql.indexOf("\n", i);
      if (eol === -1) break;
      i = eol + 1;
      cur += "\n";
    } else if (ch === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      if (end === -1) break;
      i = end + 2;
      cur += " ";
    } else if (ch === "'" || ch === '"') {
      cur += ch;
      i++;
      while (i < sql.length) {
        if (sql[i] === ch && sql[i + 1] === ch) {
          cur += ch + ch;
          i += 2;
        } else {
          const done = sql[i] === ch;
          cur += sql[i++];
          if (done) break;
        }
      }
    } else if (ch === ";") {
      if (cur.trim()) stmts.push(cur.trim());
      cur = "";
      i++;
    } else {
      cur += ch;
      i++;
    }
  }
  if (cur.trim()) stmts.push(cur.trim());
  return stmts;
}

export interface DbAdapter {
  execute(sql: string): Promise<void>;
  query<T = Record<string, unknown>>(sql: string): Promise<T[]>;
  readonly label: string;
}

export class CfRestAdapter implements DbAdapter {
  private readonly apiUrl: string;
  constructor(
    accountId: string,
    private apiToken: string,
    databaseId: string,
    public readonly label: string,
  ) {
    this.apiUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  }
  async execute(sql: string) {
    await this.run(sql);
  }
  async query<T = Record<string, unknown>>(sql: string) {
    return this.run(sql) as Promise<T[]>;
  }
  private async run(sql: string): Promise<unknown[]> {
    const res = await fetch(this.apiUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ sql }),
    });
    const data = (await res.json()) as {
      success: boolean;
      errors?: Array<{ message: string }>;
      result?: Array<{ results?: unknown[] }>;
    };
    if (!data.success)
      throw new Error(data.errors?.map((e) => e.message).join(", ") ?? "Unknown error");
    return data.result?.[0]?.results ?? [];
  }
}

export class WorkerHttpAdapter implements DbAdapter {
  constructor(
    private workerUrl: string,
    private workerSecret: string,
  ) {}
  get label() {
    return `local (${this.workerUrl})`;
  }
  async execute(sql: string): Promise<void> {
    // Miniflare local D1.exec() does not support PRAGMA or multi-statement SQL.
    const cleaned = sql
      .split("\n")
      .filter((line) => !/^\s*PRAGMA\b/i.test(line))
      .join("\n")
      .trim();
    if (!cleaned) return;
    for (const stmt of splitSqlStatements(cleaned)) await this.post("/api/v1/execute", stmt);
  }
  async query<T = Record<string, unknown>>(sql: string) {
    return this.post("/api/v1/query", sql) as Promise<T[]>;
  }
  private async post(path: string, sql: string): Promise<unknown[]> {
    const res = await fetch(`${this.workerUrl}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.workerSecret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ sql }),
    });
    if (!res.ok) throw new Error(`Worker ${path} returned ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { results?: unknown[]; error?: string };
    if (data.error) throw new Error(data.error);
    return data.results ?? [];
  }
}

export function createAdapter(target: "prod" | "local"): DbAdapter {
  if (target === "local") return new WorkerHttpAdapter("http://localhost:8787", "test-secret");
  const envPath = resolve(import.meta.dir, "../..", ".env");
  const env = existsSync(envPath) ? parseEnv(readFileSync(envPath, "utf-8")) : {};
  const accountId = env.CF_ACCOUNT_ID ?? process.env.CF_ACCOUNT_ID;
  const apiToken = env.CF_API_TOKEN ?? process.env.CF_API_TOKEN;
  if (!accountId || !apiToken) {
    throw new Error("Missing CF_ACCOUNT_ID or CF_API_TOKEN (check .env or environment)");
  }
  const dbId = env.CF_D1_DATABASE_ID ?? process.env.CF_D1_DATABASE_ID;
  if (!dbId) throw new Error("Missing CF_D1_DATABASE_ID");
  return new CfRestAdapter(accountId, apiToken, dbId, `prod (${dbId})`);
}
