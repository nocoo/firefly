import { describe, it, expect, vi, beforeEach } from "bun:test";
import worker from "../src/index.js";

type MockFn = ReturnType<typeof vi.fn>;

interface DbHooks {
  first?: MockFn;
  all?: MockFn;
  run?: MockFn;
  batch?: MockFn;
  exec?: MockFn;
}

function makeEnv(hooks: DbHooks = {}) {
  const stmt = {
    bind: vi.fn().mockReturnThis(),
    run: hooks.run ?? vi.fn().mockResolvedValue({ meta: { changes: 1 } }),
    first: hooks.first ?? vi.fn().mockResolvedValue({ 1: 1 }),
    all: hooks.all ?? vi.fn().mockResolvedValue({ results: [], meta: { changes: 0, duration: 0 } }),
  };
  const prepare = vi.fn().mockReturnValue(stmt);
  const batch = hooks.batch ?? vi.fn().mockResolvedValue([]);
  const exec = hooks.exec ?? vi.fn().mockResolvedValue({ count: 1, duration: 10 });
  return {
    env: { DB: { prepare, batch, exec }, WORKER_SECRET: "test-secret" } as any,
    stmt,
    prepare,
    batch,
    exec,
  };
}

const ctx = { waitUntil: vi.fn() } as any;

function req(path: string, init?: RequestInit & { auth?: boolean }) {
  const headers = new Headers(init?.headers);
  if (init?.auth) headers.set("Authorization", "Bearer test-secret");
  return new Request(`https://firefly.example.com${path}`, { ...init, headers });
}

function post(path: string, body: unknown, env: any, opts: { auth?: boolean; raw?: boolean } = {}) {
  return worker.fetch!(
    req(path, {
      method: "POST",
      auth: opts.auth ?? true,
      body: opts.raw ? (body as string) : JSON.stringify(body),
    }),
    env,
    ctx,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe("CORS & health/live", () => {
  it("responds to OPTIONS with CORS headers", async () => {
    const { env } = makeEnv();
    const res = await worker.fetch!(req("/any", { method: "OPTIONS" }), env, ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
    expect(res.headers.get("Access-Control-Max-Age")).toBe("86400");
  });

  it.each([
    ["/api/live", "database"],
    ["/api/v1/health", "db"],
  ])(
    "GET %s reports healthy B2 contract, missing DB, DB errors without leak, timeout, and 405 on POST",
    async (path, key) => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const okEnv = makeEnv({ first: vi.fn().mockResolvedValue({ ok: 1 }) }).env;
      const okRes = await worker.fetch!(req(path), okEnv, ctx);
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("content-type")).toBe("application/json; charset=utf-8");
      expect(okRes.headers.get("cache-control")).toBe("no-store");
      expect(okRes.headers.get("x-content-type-options")).toBe("nosniff");
      expect(okRes.headers.get("x-robots-tag")).toBe("noindex");
      const okJson: any = await okRes.json();
      expect(okJson.status).toBe("ok");
      expect(okJson.checks).toEqual({ db: "ok" });
      expect(okJson[key].connected).toBe(true);
      if (path === "/api/live") expect(okJson.component).toBe("firefly-worker");
      else expect(okJson.db.latencyMs).toBeGreaterThanOrEqual(0);
      expect(logSpy).not.toHaveBeenCalled();
      expect(infoSpy).not.toHaveBeenCalled();

      const missingEnv = { ...okEnv, DB: undefined as unknown as D1Database };
      const missingRes = await worker.fetch!(req(path), missingEnv, ctx);
      expect(missingRes.status).toBe(503);
      expect(await missingRes.json()).toMatchObject({
        status: "down",
        checks: { db: "error" },
        [key]: { connected: false },
      });
      expect(errSpy).toHaveBeenCalledWith("live_check_missing_binding", "DB");

      const badRowEnv = makeEnv({ first: vi.fn().mockResolvedValue({ ok: 0 }) }).env;
      const badRowRes = await worker.fetch!(req(path), badRowEnv, ctx);
      expect(badRowRes.status).toBe(503);
      expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "unexpected_result");

      const errEnv = makeEnv({
        first: vi.fn().mockRejectedValue(new Error("secret connection ok failed")),
      }).env;
      const errRes = await worker.fetch!(req(path), errEnv, ctx);
      expect(errRes.status).toBe(503);
      const errText = await errRes.text();
      expect(errText).not.toContain("secret connection");
      const errJson: any = JSON.parse(errText);
      expect(errJson.status).toBe("down");
      expect(errJson.checks).toEqual({ db: "error" });
      expect(errJson[key]).toEqual({ connected: false });
      expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "secret connection ok failed");

      const strEnv = makeEnv({ first: vi.fn().mockRejectedValue("string error") }).env;
      const strRes = await worker.fetch!(req(path), strEnv, ctx);
      expect(strRes.status).toBe(503);
      expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "string error");

      vi.useFakeTimers();
      try {
        const slowEnv = makeEnv({ first: vi.fn().mockReturnValue(new Promise(() => {})) }).env;
        const slowPromise = worker.fetch!(req(path), slowEnv, ctx);
        await vi.advanceTimersByTimeAsync(2_000);
        const slowRes = await slowPromise;
        expect(slowRes.status).toBe(503);
        expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "live_timeout");
      } finally {
        vi.useRealTimers();
      }

      const badMethod = await worker.fetch!(req(path, { method: "POST" }), okEnv, ctx);
      expect(badMethod.status).toBe(405);
    },
  );
});

describe("Authentication", () => {
  it.each([
    ["missing header", undefined],
    ["wrong token", "Bearer wrong-token"],
    ["malformed scheme", "Basic dXNlcjpwYXNz"],
    ["equal-length wrong token (XOR fallback)", "Bearer xxxx-xxxxxx"],
    ["different length token", "Bearer test-secret-extra"],
  ])("returns 401 for %s", async (_label, authHeader) => {
    const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?: unknown };
    expect(typeof subtle.timingSafeEqual).toBe("undefined");
    const { env } = makeEnv();
    const res = await worker.fetch!(
      req("/api/v1/query", {
        method: "POST",
        headers: authHeader ? { Authorization: authHeader } : {},
        body: JSON.stringify({ sql: "SELECT 1" }),
      }),
      env,
      ctx,
    );
    expect(res.status).toBe(401);
  });

  it("accepts valid Bearer token", async () => {
    const { env } = makeEnv();
    expect((await post("/api/v1/query", { sql: "SELECT 1" }, env)).status).toBe(200);
  });
});

describe("POST /api/v1/query", () => {
  it("returns 405 for GET and 400 for invalid JSON / bodies / empty sql", async () => {
    const { env } = makeEnv();
    expect((await worker.fetch!(req("/api/v1/query", { auth: true }), env, ctx)).status).toBe(405);
    expect((await post("/api/v1/query", "not json", env, { raw: true })).status).toBe(400);
    for (const bad of ["string", null, {}, { sql: "   " }]) {
      expect((await post("/api/v1/query", bad, env)).status).toBe(400);
    }
  });

  it.each([
    "INSERT INTO posts",
    "UPDATE INTO posts",
    "DELETE INTO posts",
    "DROP INTO posts",
    "ALTER INTO posts",
    "CREATE INTO posts",
    "PRAGMA INTO posts",
    "insert INTO posts",
    "  INSERT INTO posts",
    "WITH c AS (SELECT 1) UPDATE posts SET view_count = view_count + 1",
    "WITH x AS (SELECT 1) INSERT INTO posts (id) VALUES ('a')",
    "WITH x AS (SELECT 1) DELETE FROM posts",
    "WITH x AS (SELECT 1) REPLACE INTO posts (id) VALUES ('a')",
    "WITH x AS (SELECT 1 /* ' */)\nUPDATE t SET v='pwn' RETURNING v",
    "WITH x AS (SELECT 1 -- '\n)\nUPDATE t SET v='pwn'",
    "WITH x AS (SELECT id FROM posts) SELECT * FROM x",
    "REPLACE something",
    "VACUUM something",
    "ATTACH something",
    "DETACH something",
    "BEGIN something",
    "COMMIT something",
    "ROLLBACK something",
    "SAVEPOINT something",
    "RELEASE something",
    "-- pretend\nDELETE FROM posts",
    "/* trick */ UPDATE posts SET x=1",
  ])("rejects non-read SQL with 403 without hitting D1: %s", async (sql) => {
    const { env, prepare } = makeEnv();
    const res = await post("/api/v1/query", { sql }, env);
    expect(res.status).toBe(403);
    expect(prepare).not.toHaveBeenCalled();
  });

  it.each([
    "SELECT * FROM posts",
    "/* metric: post-fetch */ SELECT * FROM posts",
    "EXPLAIN SELECT * FROM posts",
  ])("allows read SQL: %s", async (sql) => {
    const { env } = makeEnv({
      all: vi.fn().mockResolvedValue({ results: [{ id: 1 }], meta: { changes: 0, duration: 1 } }),
    });
    const res = await post("/api/v1/query", { sql }, env);
    expect(res.status).toBe(200);
  });

  it("binds params, skips empty params, normalizes missing fields, and returns 500 on D1 errors", async () => {
    const { env, stmt } = makeEnv({
      all: vi.fn().mockResolvedValue({ results: [{ id: 1 }], meta: { changes: 0 } }),
    });
    expect(
      (
        await post(
          "/api/v1/query",
          { sql: "SELECT * FROM posts WHERE id = ?", params: ["p-1"] },
          env,
        )
      ).status,
    ).toBe(200);
    expect(stmt.bind).toHaveBeenCalledWith("p-1");

    stmt.bind.mockClear();
    expect((await post("/api/v1/query", { sql: "SELECT 1", params: [] }, env)).status).toBe(200);
    expect(stmt.bind).not.toHaveBeenCalled();

    const empty = makeEnv({ all: vi.fn().mockResolvedValue({}) });
    expect(await (await post("/api/v1/query", { sql: "SELECT 1" }, empty.env)).json()).toEqual({
      results: [],
      meta: { changes: 0, duration: 0 },
    });

    for (const err of [new Error("Query failed"), "string error"]) {
      const fail = makeEnv({ all: vi.fn().mockRejectedValue(err) });
      const res = await post("/api/v1/query", { sql: "SELECT 1" }, fail.env);
      expect(res.status).toBe(500);
      expect(((await res.json()) as any).error).toContain("D1 query failed");
    }
  });
});

describe("POST /api/v1/execute", () => {
  it("validates body and executes single, trailing-semicolon, batch, and multi-statement SQL", async () => {
    const { env } = makeEnv();
    for (const bad of [null, {}]) {
      expect((await post("/api/v1/execute", bad, env)).status).toBe(400);
    }

    const single = makeEnv({
      all: vi.fn().mockResolvedValue({ results: [], meta: { changes: 1, duration: 5 } }),
    });
    const singleRes = await post(
      "/api/v1/execute",
      { sql: "DELETE FROM posts WHERE id = ?;", params: ["1"] },
      single.env,
    );
    expect(singleRes.status).toBe(200);
    expect(single.exec).not.toHaveBeenCalled();
    expect(single.stmt.bind).toHaveBeenCalledWith("1");

    const batch = makeEnv({
      batch: vi.fn().mockResolvedValue([
        { results: [], meta: { changes: 1 } },
        { results: undefined, meta: undefined },
      ]),
    });
    const batchRes = await post(
      "/api/v1/execute",
      {
        statements: [
          { sql: "INSERT INTO posts (id) VALUES (?)", params: ["1"] },
          { sql: "DELETE FROM posts", params: [] },
        ],
      },
      batch.env,
    );
    expect(batchRes.status).toBe(200);
    const batchJson: any = await batchRes.json();
    expect(batchJson.results).toHaveLength(2);
    expect(batchJson.results[1]).toEqual({ results: [], meta: { changes: 0, duration: 0 } });

    for (const sql of [
      "PRAGMA foreign_keys = OFF; DROP TABLE IF EXISTS temp;",
      "SELECT 1;SELECT 2",
    ]) {
      const multi = makeEnv({ exec: vi.fn().mockResolvedValue({ count: 2, duration: 10 }) });
      const res = await post("/api/v1/execute", { sql }, multi.env);
      expect(res.status).toBe(200);
      expect(multi.exec).toHaveBeenCalledWith(sql);
      expect(await res.json()).toEqual({ results: [], meta: { count: 2, duration: 10 } });
    }

    const empty = makeEnv({ all: vi.fn().mockResolvedValue({}) });
    expect(
      await (await post("/api/v1/execute", { sql: "DELETE FROM posts" }, empty.env)).json(),
    ).toEqual({
      results: [],
      meta: { changes: 0, duration: 0 },
    });

    for (const err of [new Error("Execute failed"), "string error"]) {
      const fail = makeEnv({ all: vi.fn().mockRejectedValue(err) });
      const res = await post("/api/v1/execute", { sql: "DELETE FROM posts" }, fail.env);
      expect(res.status).toBe(500);
      expect(((await res.json()) as any).error).toContain("D1 execute failed");
    }
  });
});

describe("FTS routing & 404", () => {
  it.each([
    ["/api/v1/fts-sync", { action: "upsert", postId: "p-1", title: "T" }],
    ["/api/v1/fts-search", { query: "hello" }],
  ])("%s requires auth and routes when authorized", async (path, body) => {
    const { env } = makeEnv({
      first: vi.fn().mockResolvedValue({ rowid: 1, count: 0 }),
      all: vi.fn().mockResolvedValue({ results: [] }),
    });
    expect((await post(path, body, env, { auth: false })).status).toBe(401);
    expect((await post(path, body, env)).status).toBe(200);
  });

  it("returns 404 for unknown paths", async () => {
    const { env } = makeEnv();
    expect((await worker.fetch!(req("/"), env, ctx)).status).toBe(404);
    expect((await worker.fetch!(req("/unknown"), env, ctx)).status).toBe(404);
    expect((await post("/api/v1/unknown", {}, env)).status).toBe(404);
  });
});
