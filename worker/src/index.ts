import pkg from "../../package.json";
import { handleFtsSearch, handleFtsSync } from "./fts";

const VERSION = pkg.version;
const bootTime = Date.now();

export interface Env {
  DB: D1Database;
  WORKER_SECRET: string;
}

// Fail-closed read-only gate for /api/v1/query: strip leading comments, allow only SELECT/EXPLAIN (WITH rejected).
const READ_FIRST_KEYWORDS = new Set(["SELECT", "EXPLAIN"]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

const DEFAULT_META = { changes: 0, duration: 0 };

function stripSqlPrelude(sql: string): string {
  let out = sql;
  let prev = "";
  while (prev !== out) {
    prev = out;
    out = out
      .replace(/^\s+/, "")
      .replace(/^--[^\n]*(\n|$)/, "")
      .replace(/^\/\*[\s\S]*?\*\//, "");
  }
  return out;
}

function isReadOnlySql(sql: string): boolean {
  const match = stripSqlPrelude(sql).match(/^([A-Za-z]+)/);
  return match !== null && READ_FIRST_KEYWORDS.has(match[1].toUpperCase());
}

function bindStmt(db: D1Database, sql: string, params?: unknown[]): D1PreparedStatement {
  const stmt = db.prepare(sql);
  return Array.isArray(params) && params.length > 0 ? stmt.bind(...params) : stmt;
}

function normResult(r: Partial<Pick<D1Result, "results" | "meta">>) {
  return { results: r.results ?? [], meta: r.meta ?? DEFAULT_META };
}

async function probeDb(
  env: Env,
  sql: string,
  withLatency = false,
): Promise<{ connected: boolean; latencyMs?: number; error?: string }> {
  try {
    const start = performance.now();
    await env.DB.prepare(sql).first();
    return withLatency
      ? { connected: true, latencyMs: Math.round(performance.now() - start) }
      : { connected: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { connected: false, error: msg.replace(/\bok\b/gi, "***") };
  }
}

function healthResponse(
  probe: { connected: boolean; latencyMs?: number; error?: string },
  extra: Record<string, unknown>,
): Response {
  return Response.json(
    {
      status: probe.connected ? "ok" : "error",
      version: VERSION,
      uptime: Math.round((Date.now() - bootTime) / 1000),
      timestamp: new Date().toISOString(),
      ...extra,
    },
    { status: probe.connected ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}

async function handleHealth(env: Env): Promise<Response> {
  const db = await probeDb(env, "SELECT 1", true);
  return healthResponse(db, { db });
}

async function handleLive(env: Env): Promise<Response> {
  const database = await probeDb(env, "SELECT 1 AS probe");
  return healthResponse(database, { component: "firefly-worker", database });
}

async function handleQuery(body: unknown, env: Env): Promise<Response> {
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { sql, params } = body as { sql?: string; params?: unknown[] };
  if (typeof sql !== "string" || sql.trim().length === 0) {
    return Response.json({ error: "Missing or empty sql" }, { status: 400 });
  }
  if (!isReadOnlySql(sql)) {
    return Response.json({ error: "Write queries not allowed on /api/v1/query" }, { status: 403 });
  }
  try {
    return Response.json(normResult(await bindStmt(env.DB, sql, params).all()));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json({ error: `D1 query failed: ${msg}` }, { status: 500 });
  }
}

async function handleExecute(body: unknown, env: Env): Promise<Response> {
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { sql, params, statements } = body as {
    sql?: string;
    params?: unknown[];
    statements?: Array<{ sql: string; params?: unknown[] }>;
  };

  try {
    if (Array.isArray(statements) && statements.length > 0) {
      const results = await env.DB.batch(statements.map((s) => bindStmt(env.DB, s.sql, s.params)));
      return Response.json({ results: results.map(normResult) });
    }
    if (typeof sql !== "string" || sql.trim().length === 0) {
      return Response.json({ error: "Missing or empty sql" }, { status: 400 });
    }
    // Multi-statement SQL (e.g. PRAGMA + DDL) uses exec() to preserve connection-scoped state.
    if (/;\s*\S/.test(sql)) {
      const result = await env.DB.exec(sql);
      return Response.json({
        results: [],
        meta: { count: result.count, duration: result.duration },
      });
    }
    return Response.json(normResult(await bindStmt(env.DB, sql, params).all()));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json({ error: `D1 execute failed: ${msg}` }, { status: 500 });
  }
}

async function secureCompare(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.byteLength !== bufB.byteLength) return false;
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (x: BufferSource, y: BufferSource) => boolean;
  };
  if (typeof subtle.timingSafeEqual === "function") return subtle.timingSafeEqual(bufA, bufB);
  let diff = 0;
  for (let i = 0; i < bufA.byteLength; i++) diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  return diff === 0;
}

async function authenticate(request: Request, env: Env): Promise<Response | null> {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !(await secureCompare(authHeader, `Bearer ${env.WORKER_SECRET}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

async function parseJsonBody(request: Request): Promise<unknown | Response> {
  try {
    return await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
}

const POST_ROUTES: Record<string, (body: unknown, env: Env) => Promise<Response>> = {
  "/api/v1/query": handleQuery,
  "/api/v1/execute": handleExecute,
  "/api/v1/fts-sync": (body, env) => handleFtsSync(body, env.DB),
  "/api/v1/fts-search": (body, env) => handleFtsSearch(body, env.DB),
};

const worker: ExportedHandler<Env> = {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    if (path === "/api/live" || path === "/api/v1/health") {
      if (request.method !== "GET") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
      }
      return path === "/api/live" ? handleLive(env) : handleHealth(env);
    }

    if (path.startsWith("/api/v1/")) {
      const authError = await authenticate(request, env);
      if (authError) return authError;
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
      }
      const body = await parseJsonBody(request);
      if (body instanceof Response) return body;
      if (Object.hasOwn(POST_ROUTES, path)) return POST_ROUTES[path](body, env);
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },
};

export default worker;
