import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createAdapter, type DbAdapter, splitSqlStatements } from "./db-adapter.ts";

interface MigrationFile {
  name: string;
  path: string;
  checksum: string;
}
interface AppliedMigration {
  name: string;
  applied_at: number;
  checksum: string;
}
export interface ApplyResult {
  applied: string[];
  skipped: string[];
  warnings: string[];
}

const DIR = resolve(import.meta.dir);
const SQL_RE = /^(\d{3})-.+\.sql$/;
const BATCH_MARKER = "-- @batch";
const CREATE_TABLE =
  "CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, applied_at INTEGER NOT NULL DEFAULT (unixepoch()), checksum TEXT NOT NULL)";
const SKIPPABLE = /duplicate column name|(?:table|index) .* already exists/i;

function discoverMigrations(): MigrationFile[] {
  return readdirSync(DIR)
    .filter((f) => SQL_RE.test(f))
    .sort()
    .map((filename) => {
      const path = resolve(DIR, filename);
      const checksum = createHash("sha256").update(readFileSync(path, "utf-8")).digest("hex");
      return { name: filename.replace(/\.sql$/, ""), path, checksum };
    });
}

function parseMigration(sql: string): { preBatch: string[]; batchSql: string | null } {
  const idx = sql.indexOf(BATCH_MARKER);
  if (idx === -1) return { preBatch: splitSqlStatements(sql), batchSql: null };
  const batchStmts = splitSqlStatements(sql.slice(idx + BATCH_MARKER.length));
  return {
    preBatch: splitSqlStatements(sql.slice(0, idx)),
    batchSql: batchStmts.length > 0 ? `${batchStmts.join(";\n")};` : null,
  };
}

async function applyOne(adapter: DbAdapter, m: MigrationFile): Promise<void> {
  const { preBatch, batchSql } = parseMigration(readFileSync(m.path, "utf-8"));
  const mode = batchSql ? `${preBatch.length} pre-batch + batch` : `${preBatch.length} statements`;
  console.log(`▸ Applying ${m.name} (${mode})...`);
  for (const stmt of preBatch) {
    const preview = stmt.substring(0, 70).replace(/\n/g, " ");
    try {
      await adapter.execute(stmt);
      console.log(`  ✓ ${preview}...`);
    } catch (err) {
      if (SKIPPABLE.test(String(err))) {
        console.log(`  ⊘ ${preview} (already exists, skipping)`);
        continue;
      }
      throw err;
    }
  }
  if (batchSql) {
    console.log("  ▸ Executing batch section...");
    try {
      await adapter.execute(batchSql);
      console.log("  ✓ Batch executed successfully");
    } catch (err) {
      console.log(`  ✗ Batch failed: ${String(err)}`);
      throw err;
    }
  }
  await adapter.execute(
    `INSERT INTO _migrations (name, checksum) VALUES ('${m.name}', '${m.checksum}')`,
  );
  console.log(`  ✓ Recorded ${m.name}`);
}

async function loadState(target: "prod" | "local") {
  const adapter = createAdapter(target);
  console.log(`▸ Target: ${adapter.label}`);
  await adapter.execute(CREATE_TABLE);
  const discovered = discoverMigrations();
  const applied = await adapter.query<AppliedMigration>(
    "SELECT name, applied_at, checksum FROM _migrations ORDER BY id",
  );
  return { adapter, discovered, applied, appliedMap: new Map(applied.map((a) => [a.name, a])) };
}

export async function applyAll(target: "prod" | "local"): Promise<ApplyResult> {
  const { adapter, discovered, applied, appliedMap } = await loadState(target);
  const warnings = discovered.flatMap((m) => {
    const prev = appliedMap.get(m.name);
    if (!prev || prev.checksum === m.checksum) return [];
    return [
      `Checksum mismatch for ${m.name}: recorded=${prev.checksum.slice(0, 12)}… current=${m.checksum.slice(0, 12)}…`,
    ];
  });
  for (const a of applied) {
    if (!discovered.some((d) => d.name === a.name)) {
      throw new Error(`Migration "${a.name}" is recorded as applied but the .sql file is missing`);
    }
  }
  const pending = discovered.filter((d) => !appliedMap.has(d.name));
  const skipped = discovered.filter((d) => appliedMap.has(d.name)).map((d) => d.name);
  console.log(`▸ Found ${discovered.length} migration files, ${applied.length} already applied`);
  if (pending.length === 0) {
    console.log("▸ All up-to-date");
    return { applied: [], skipped, warnings };
  }
  const done: string[] = [];
  for (const m of pending) {
    await applyOne(adapter, m);
    done.push(m.name);
  }
  return { applied: done, skipped, warnings };
}

export async function status(target: "prod" | "local"): Promise<void> {
  const { discovered, applied, appliedMap } = await loadState(target);
  console.log("\n  Migration              Status      Applied At            Checksum");
  console.log("  ─────────────────────  ──────────  ────────────────────  ────────────");
  for (const m of discovered) {
    const prev = appliedMap.get(m.name);
    if (prev) {
      const date = new Date(prev.applied_at * 1000).toISOString().replace("T", " ").slice(0, 19);
      const mark = prev.checksum === m.checksum ? "✓" : "⚠ changed";
      console.log(`  ${m.name.padEnd(23)} applied     ${date}  ${mark}`);
    } else {
      console.log(`  ${m.name.padEnd(23)} pending     ${"—".padEnd(19)}  —`);
    }
  }
  for (const a of applied) {
    if (!discovered.some((d) => d.name === a.name)) {
      console.log(`  ${a.name.padEnd(23)} ⚠ MISSING   —                     —`);
    }
  }
  const pendingCount = discovered.filter((d) => !appliedMap.has(d.name)).length;
  console.log(`\n  ${applied.length} applied, ${pendingCount} pending`);
}
