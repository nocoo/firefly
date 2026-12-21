import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { createDb, type Db, DbError, type DbQueryResult, getDb, resetDb } from "./db";

const REMOTE = "https://firefly.worker.dev";
const LOCAL = "http://localhost:8787";
const emptyRes = { results: [], meta: { changes: 0, duration: 0 } };

const okRes = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
});

const rejectRes = (err: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.reject(err),
});

const mockFetch = (status: number, body: unknown) => vi.fn().mockResolvedValue(okRes(body, status));

describe("createDb & getDb", () => {
  afterEach(() => {
    resetDb();
    vi.unstubAllEnvs();
  });

  it.each([
    ["", "s", "workerUrl is required"],
    [REMOTE, "", "workerSecret is required"],
  ])("createDb(%j, %j) throws %s", (url, secret, msg) => {
    expect(() => createDb(url, secret)).toThrow(msg);
  });

  it.each([
    ["", "s"],
    [REMOTE, ""],
  ])("getDb throws when env missing (%j, %j)", (url, secret) => {
    vi.stubEnv("WORKER_URL", url);
    vi.stubEnv("WORKER_SECRET", secret);
    expect(() => getDb()).toThrow("WORKER_URL and WORKER_SECRET are required");
  });

  it("getDb returns singleton and resetDb clears it", () => {
    vi.stubEnv("WORKER_URL", REMOTE);
    vi.stubEnv("WORKER_SECRET", "s");
    const db1 = getDb();
    expect(getDb()).toBe(db1);
    resetDb();
    expect(getDb()).not.toBe(db1);
  });
});

describe("db.query", () => {
  let db: Db;

  beforeEach(() => {
    db = createDb(REMOTE, "test_secret");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("posts sql + params to /api/v1/query with bearer auth and defaults params", async () => {
    const res: DbQueryResult = { results: [{ id: "1" }], meta: { changes: 0, duration: 1 } };
    const fetchMock = mockFetch(200, res);
    vi.stubGlobal("fetch", fetchMock);

    expect(await db.query("SELECT * FROM users WHERE id = ?", ["1"])).toEqual(res);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${REMOTE}/api/v1/query`);
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer test_secret",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(init.body as string)).toEqual({
      sql: "SELECT * FROM users WHERE id = ?",
      params: ["1"],
    });

    await db.query("SELECT 1");
    expect(
      JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string).params,
    ).toEqual([]);
  });

  it.each([
    ["HTTP 403 msg", okRes({ error: "No writes" }, 403), "DELETE FROM u", "http", 403, "No writes"],
    ["HTTP 500 fallback", okRes({}, 500), "SELECT 1", "http", 500, "HTTP 500"],
    [
      "HTTP 500 Network prefix",
      okRes({ error: "Network error: downstream" }, 500),
      "SELECT 1",
      "http",
      500,
      "Network error: downstream",
    ],
    ["HTTP 502 bad json", rejectRes(new Error("bad"), 502), "SELECT 1", "http", 502, "HTTP 502"],
    [
      "200 SyntaxError",
      rejectRes(new SyntaxError("Bad JSON")),
      "SELECT 1",
      "http",
      undefined,
      "Malformed response body: Bad JSON",
    ],
    [
      "200 generic Error",
      rejectRes(new Error("parser")),
      "SELECT 1",
      "http",
      undefined,
      "Malformed response body: parser",
    ],
    [
      "200 unrelated TypeError",
      rejectRes(new TypeError("unrelated")),
      "SELECT 1",
      "http",
      undefined,
      "Malformed response body: unrelated",
    ],
  ])("throws non-retryable DbError on %s", async (_l, response, sql, kind, status, message) => {
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);
    await expect(db.query(sql)).rejects.toMatchObject({ kind, status, message });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("classifies fetch rejections as network DbError preserving cause and stringifies non-Errors", async () => {
    expect(new DbError("plain").kind).toBe("network");
    const cause = new TypeError("fetch failed");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(cause));
    await expect(db.query("PRAGMA table_info(posts)")).rejects.toMatchObject({
      kind: "network",
      status: undefined,
      message: "Network error: fetch failed",
      cause,
    });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("raw string"));
    await expect(db.query("PRAGMA foreign_keys")).rejects.toMatchObject({
      kind: "network",
      message: "Network error: raw string",
    });
  });

  it.each([
    [REMOTE, 3],
    [LOCAL, 5],
  ])("exhausts retry budget for %s (%d attempts)", async (url, attempts) => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(createDb(url, "s").query("SELECT 1")).rejects.toMatchObject({ kind: "network" });
    expect(fetchMock).toHaveBeenCalledTimes(attempts);
  });

  it.each(["WITH c AS (SELECT 1) UPDATE posts SET a=1", "PRAGMA foreign_keys"])(
    "does not retry non-SELECT %s",
    async (sql) => {
      const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
      vi.stubGlobal("fetch", fetchMock);
      await expect(db.query(sql)).rejects.toBeInstanceOf(DbError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["fetch rejection", () => vi.fn().mockRejectedValueOnce(new TypeError("fetch failed"))],
    [
      "body TypeError + Error cause",
      () =>
        vi
          .fn()
          .mockResolvedValueOnce(
            rejectRes(new TypeError("terminated", { cause: new Error("other side closed") })),
          ),
    ],
    [
      "body TypeError + string cause",
      () =>
        vi.fn().mockResolvedValueOnce(rejectRes(new TypeError("x", { cause: "UND_ERR_SOCKET" }))),
    ],
  ])("retries transient %s and succeeds", async (_label, makeFetch) => {
    const fetchMock = makeFetch().mockResolvedValueOnce(okRes(emptyRes));
    vi.stubGlobal("fetch", fetchMock);
    expect(await db.query("SELECT 1")).toEqual(emptyRes);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("warns and waits backoff outside test env", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VITEST", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(okRes(emptyRes));
    vi.stubGlobal("fetch", fetchMock);

    const p = db.query("SELECT 1");
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("/api/v1/query attempt 1/3"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("firstOrNull, execute, batch, call", () => {
  const db = createDb(REMOTE, "secret");
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [[{ id: "1" }, { id: "2" }], { id: "1" }],
    [[], null],
  ])("firstOrNull returns %j -> %j", async (rows, expected) => {
    vi.stubGlobal("fetch", mockFetch(200, { results: rows, meta: { changes: 0, duration: 0 } }));
    expect(await db.firstOrNull("SELECT * FROM users")).toEqual(expected);
  });

  it("execute and batch post to /api/v1/execute without retrying", async () => {
    const execMock = mockFetch(200, { results: [], meta: { changes: 1, duration: 5 } });
    vi.stubGlobal("fetch", execMock);
    expect(await db.execute("DELETE FROM t")).toEqual({ changes: 1, duration: 5 });

    const batchMock = mockFetch(200, { results: [emptyRes] });
    vi.stubGlobal("fetch", batchMock);
    expect(await db.batch([{ sql: "INSERT INTO t VALUES (1)" }])).toEqual([emptyRes]);

    const fail = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fail);
    await expect(db.execute("UPDATE t SET a = ?", [1])).rejects.toBeInstanceOf(DbError);
    await expect(db.batch([{ sql: "DELETE FROM t" }])).rejects.toBeInstanceOf(DbError);
    expect(fail).toHaveBeenCalledTimes(2);
  });

  it("call skips retry by default and retries network errors only when idempotent", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { ok: true }));
    expect(await db.call("/api/v1/custom", { a: 1 })).toEqual({ ok: true });

    const fail = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fail);
    await expect(db.call("/api/v1/custom", {})).rejects.toBeInstanceOf(DbError);
    expect(fail).toHaveBeenCalledTimes(1);

    const retry = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(okRes({ hits: 1 }));
    vi.stubGlobal("fetch", retry);
    expect(await db.call("/api/v1/fts-search", {}, { retry: "idempotent" })).toEqual({ hits: 1 });
    expect(retry).toHaveBeenCalledTimes(2);

    const httpErr = mockFetch(500, { error: "app boom" });
    vi.stubGlobal("fetch", httpErr);
    await expect(db.call("/api/v1/fts-search", {}, { retry: "idempotent" })).rejects.toThrow(
      "app boom",
    );
    expect(httpErr).toHaveBeenCalledTimes(1);
  });
});
