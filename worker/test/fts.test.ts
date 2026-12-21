import { describe, it, expect, vi, beforeEach } from "bun:test";
import { segmentText, sanitizeFtsQuery, handleFtsSync, handleFtsSearch } from "../src/fts.js";

type MockFn = ReturnType<typeof vi.fn>;

function makeDb(hooks: { first?: MockFn; all?: MockFn; run?: MockFn; batch?: MockFn } = {}) {
  const stmt = {
    bind: vi.fn().mockReturnThis(),
    run: hooks.run ?? vi.fn().mockResolvedValue({ meta: { changes: 1 } }),
    first: hooks.first ?? vi.fn().mockResolvedValue(null),
    all: hooks.all ?? vi.fn().mockResolvedValue({ results: [], meta: { changes: 0 } }),
  };
  const prepare = vi.fn().mockReturnValue(stmt);
  const batch = hooks.batch ?? vi.fn().mockResolvedValue([]);
  return { db: { prepare, batch } as unknown as D1Database, stmt, prepare, batch };
}

beforeEach(() => vi.restoreAllMocks());

describe("segmentText", () => {
  it.each([
    ["", ""],
    [null as unknown as string, ""],
    [undefined as unknown as string, ""],
    ["Hello World", "hello world"],
    ["UPPERCASE", "uppercase"],
    ["hello, world!", "hello world"],
  ])("segmentText(%j) -> %j", (input, expected) => {
    expect(segmentText(input)).toBe(expected);
  });

  it("segments CJK and mixed CJK/Latin text", () => {
    expect(segmentText("你好世界")).toMatch(/你好.*世界/);
    const mixed = segmentText("Hello 世界 Test");
    expect(mixed).toContain("hello");
    expect(mixed).toContain("世界");
    expect(mixed).toContain("test");
  });
});

describe("sanitizeFtsQuery", () => {
  it.each([
    ["", ""],
    ["   ", ""],
    ["hello world", '"hello" "world"'],
    ['"exact phrase"', '"exact phrase"'],
    ["cloud*", '"cloud"*'],
    ['hello "exact phrase" world', '"hello" "exact phrase" "world"'],
    ["hello:world test", '"hello" "world" "test"'],
    ["hello* world*", '"hello"* "world"*'],
    ['""', ""],
    ['"..."', ""],
    [":+^", ""],
    [":*", ""],
  ])("sanitizeFtsQuery(%j) -> %j", (input, expected) => {
    expect(sanitizeFtsQuery(input)).toBe(expected);
  });

  it("handles CJK, CJK prefix, and nested quotes", () => {
    expect(sanitizeFtsQuery("你好世界").length).toBeGreaterThan(0);
    expect(sanitizeFtsQuery("你好*")).toContain("*");
    expect(typeof sanitizeFtsQuery('"hello "world""')).toBe("string");
  });
});

describe("handleFtsSync", () => {
  it.each([
    [null, "Invalid request body"],
    ["string", "Invalid request body"],
    [{ action: "delete" }, "rowid is required for delete"],
    [{ action: "upsert" }, "postId is required for upsert"],
    [{ action: "invalid" }, "Unknown action"],
  ])("returns 400 for invalid body %o", async (body, msg) => {
    const { db } = makeDb();
    const res = await handleFtsSync(body, db);
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toContain(msg);
  });

  it("deletes FTS entry by rowid", async () => {
    const { db, stmt } = makeDb();
    const res = await handleFtsSync({ action: "delete", rowid: 42 }, db);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, action: "delete", rowid: 42 });
    expect(stmt.bind).toHaveBeenCalledWith(42);
  });

  it("handles upsert not-found (404), full fields, and omitted optional fields", async () => {
    const missing = makeDb({ first: vi.fn().mockResolvedValue(null) });
    expect((await handleFtsSync({ action: "upsert", postId: "nope" }, missing.db)).status).toBe(
      404,
    );

    const ok = makeDb({ first: vi.fn().mockResolvedValue({ rowid: 123 }) });
    const res1 = await handleFtsSync(
      { action: "upsert", postId: "p-1", title: "Title", content: "Body", excerpt: "Ex" },
      ok.db,
    );
    expect(res1.status).toBe(200);
    expect(await res1.json()).toEqual({ ok: true, action: "upsert", postId: "p-1" });
    expect(ok.batch).toHaveBeenCalled();

    const res2 = await handleFtsSync({ action: "upsert", postId: "p-1" }, ok.db);
    expect(res2.status).toBe(200);
  });
});

describe("handleFtsSearch", () => {
  it.each([null, {}, { query: "   " }])("returns 400 for invalid body %o", async (body) => {
    const { db } = makeDb();
    expect((await handleFtsSearch(body, db)).status).toBe(400);
  });

  it("returns empty results when sanitized query is empty", async () => {
    const { db } = makeDb();
    const res = await handleFtsSearch({ query: '""' }, db);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ posts: [], snippets: {}, total: 0, page: 1, pageSize: 20 });
  });

  it("executes search with author joins, snippets extraction, and status filter", async () => {
    const { db, prepare, stmt } = makeDb({
      all: vi.fn().mockResolvedValue({
        results: [
          { id: "p-1", title: "T", slug: "t", search_snippet: "<mark>hello</mark>" },
          { id: "p-2", title: "T2", slug: "t2" },
        ],
      }),
      first: vi.fn().mockResolvedValue({ count: 2 }),
    });

    const res = await handleFtsSearch({ query: "hello", status: "published" }, db);
    expect(res.status).toBe(200);
    const json: any = await res.json();
    expect(json).toEqual({
      posts: [
        { id: "p-1", title: "T", slug: "t" },
        { id: "p-2", title: "T2", slug: "t2" },
      ],
      snippets: { "p-1": "<mark>hello</mark>" },
      total: 2,
      page: 1,
      pageSize: 20,
    });
    const sql = String(prepare.mock.calls[0][0]);
    expect(sql).toContain("LEFT JOIN ai_agents a ON p.ai_agent_id = a.id");
    expect(sql).toContain("LEFT JOIN humans h ON p.human_id = h.id");
    expect(stmt.bind).toHaveBeenCalledWith('"hello"', "published", 20, 0);
  });

  it.each([
    [{ page: 3, pageSize: 10 }, 3, 10],
    [{ page: -5 }, 1, 20],
    [{ page: Number.NaN }, 1, 20],
    [{ pageSize: 0 }, 1, 20],
    [{ pageSize: 500 }, 1, 100],
  ])("clamps pagination %o -> page=%i pageSize=%i", async (opts, page, pageSize) => {
    const { db } = makeDb({ first: vi.fn().mockResolvedValue({ count: 0 }) });
    const res = await handleFtsSearch({ query: "test", ...opts }, db);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ page, pageSize });
  });

  it("handles missing count, undefined results, and D1 Error/non-Error throws", async () => {
    const noCount = makeDb({
      all: vi.fn().mockResolvedValue({ results: [{ id: "p-1", search_snippet: "s" }] }),
      first: vi.fn().mockResolvedValue(null),
    });
    expect(
      ((await (await handleFtsSearch({ query: "test" }, noCount.db)).json()) as any).total,
    ).toBe(1);

    const noRes = makeDb({
      all: vi.fn().mockResolvedValue({}),
      first: vi.fn().mockResolvedValue({ count: 0 }),
    });
    expect(
      ((await (await handleFtsSearch({ query: "test" }, noRes.db)).json()) as any).posts,
    ).toEqual([]);

    for (const err of [new Error("DB down"), "string error"]) {
      const fail = makeDb({ all: vi.fn().mockRejectedValue(err) });
      const res = await handleFtsSearch({ query: "test" }, fail.db);
      expect(res.status).toBe(500);
      expect(((await res.json()) as any).error).toContain("FTS search failed");
    }
  });
});
