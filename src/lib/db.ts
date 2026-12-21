export interface DbMeta {
  changes: number;
  duration: number;
}

export interface DbQueryResult<T = Record<string, unknown>> {
  results: T[];
  meta: DbMeta;
}

export interface DbBatchStatement {
  sql: string;
  params?: unknown[];
}

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  firstOrNull<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<DbMeta>;
  batch(statements: DbBatchStatement[]): Promise<DbQueryResult[]>;
  call<T = unknown>(
    path: string,
    body: unknown,
    options?: { retry?: "none" | "idempotent" },
  ): Promise<T>;
}

export type DbErrorKind = "network" | "http";

export class DbError extends Error {
  public readonly kind: DbErrorKind;

  constructor(
    message: string,
    public readonly status?: number,
    kind?: DbErrorKind,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "DbError";
    this.kind = kind ?? (status === undefined ? "network" : "http");
  }
}

const LOCAL_RETRY_DELAYS_MS = [100, 300, 1000, 3000] as const;
const REMOTE_RETRY_DELAYS_MS = [100, 300] as const;
const RETRYABLE_SELECT_RE = /^\s*SELECT\b/i;
const LOCALHOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(?::|\/|$)/i;
const TRANSPORT_BODY_RE =
  /terminated|UND_ERR_SOCKET|other side closed|socket hang up|ECONNRESET|aborted/;

const isTestEnv = () => process.env.NODE_ENV === "test" || process.env.VITEST === "true";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

function isTransportBodyFailure(err: unknown): boolean {
  if (!(err instanceof TypeError)) return false;
  const causeMsg =
    err.cause instanceof Error ? err.cause.message : typeof err.cause === "string" ? err.cause : "";
  return TRANSPORT_BODY_RE.test(`${err.message} ${causeMsg}`);
}

export function createDb(workerUrl: string, workerSecret: string): Db {
  if (!workerUrl) throw new Error("workerUrl is required");
  if (!workerSecret) throw new Error("workerSecret is required");

  const retryDelays = LOCALHOST_RE.test(workerUrl) ? LOCAL_RETRY_DELAYS_MS : REMOTE_RETRY_DELAYS_MS;
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${workerSecret}`,
  };

  async function postOnce<T>(path: string, body: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${workerUrl}${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new DbError(`Network error: ${errMsg(err)}`, undefined, "network", { cause: err });
    }

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new DbError((data as { error?: string }).error ?? `HTTP ${res.status}`, res.status);
    }

    try {
      return (await res.json()) as T;
    } catch (err) {
      if (isTransportBodyFailure(err)) {
        throw new DbError(`Network error: ${errMsg(err)}`, undefined, "network", { cause: err });
      }
      throw new DbError(`Malformed response body: ${errMsg(err)}`, undefined, "http", {
        cause: err,
      });
    }
  }

  async function postWithRetry<T>(path: string, body: unknown): Promise<T> {
    const attempts = retryDelays.length + 1;
    for (let i = 0; ; i++) {
      try {
        return await postOnce<T>(path, body);
      } catch (err) {
        if (!(err instanceof DbError) || err.kind !== "network" || i >= attempts - 1) throw err;
        const testEnv = isTestEnv();
        if (!testEnv) {
          console.warn(
            `[db] ${path} attempt ${i + 1}/${attempts} failed: ${err.message} — retrying`,
          );
        }
        await sleep(testEnv ? 0 : retryDelays[i]);
      }
    }
  }

  async function query<T>(sql: string, params: unknown[] = []): Promise<DbQueryResult<T>> {
    const payload = { sql, params };
    return RETRYABLE_SELECT_RE.test(sql)
      ? postWithRetry<DbQueryResult<T>>("/api/v1/query", payload)
      : postOnce<DbQueryResult<T>>("/api/v1/query", payload);
  }

  return {
    query,
    async firstOrNull<T>(sql: string, params?: unknown[]): Promise<T | null> {
      return (await query<T>(sql, params)).results[0] ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<DbMeta> {
      return (await postOnce<DbQueryResult>("/api/v1/execute", { sql, params })).meta;
    },
    async batch(statements: DbBatchStatement[]): Promise<DbQueryResult[]> {
      return (await postOnce<{ results: DbQueryResult[] }>("/api/v1/execute", { statements }))
        .results;
    },
    call<T>(path: string, body: unknown, options?: { retry?: "none" | "idempotent" }): Promise<T> {
      return options?.retry === "idempotent"
        ? postWithRetry<T>(path, body)
        : postOnce<T>(path, body);
    },
  };
}

let _db: Db | undefined;

export function getDb(): Db {
  if (!_db) {
    const { WORKER_URL: url, WORKER_SECRET: secret } = process.env;
    if (!url || !secret) throw new Error("WORKER_URL and WORKER_SECRET are required");
    _db = createDb(url, secret);
  }
  return _db;
}

export function resetDb(): void {
  _db = undefined;
}
