import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb, createMockPostWithAgent } from "@/data/core/test-utils";
import {
  batchUpdatePosts,
  createPost,
  deletePost,
  ftsSync,
  getAdjacentPosts,
  getPostById,
  getPostBySlug,
  getPostRowid,
  getPostsTagsMap,
  getPostTags,
  getRelatedPosts,
  invalidatePostCaches,
  listMonthlyArchives,
  listPosts,
  listPostYears,
  refreshAllCategoryPostCounts,
  refreshAllTagPostCounts,
  refreshCategoryPostCount,
  searchPosts,
  setPostTags,
  updatePost,
  type ListPostsOptions,
} from "./post";

const samplePost = createMockPostWithAgent({
  id: "post-1",
  title: "Hello World",
  slug: "hello-world",
  content: "# Hello\n\nWorld content here.",
  content_html: "<h1>Hello</h1>\n<p>World content here.</p>\n",
  excerpt: "Hello World content here.",
  category_id: "cat-1",
  category_name: "Tech",
  category_slug: "tech",
});

const emptyMeta = { changes: 0, duration: 1 };
const okExec = { changes: 1, duration: 1 };

describe("post entity", () => {
  let db: Db;

  beforeEach(() => {
    db = createMockDb();
    invalidatePostCaches();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("listPosts & count cache", () => {
    it.each<[string, ListPostsOptions, string, unknown[]]>([
      ["defaults", {}, "ORDER BY p.published_at DESC, p.created_at DESC", [20, 0]],
      ["status", { status: "published" }, "p.status = ?", ["published", 20, 0]],
      ["categoryId", { categoryId: "cat-1" }, "p.category_id = ?", ["cat-1", 20, 0]],
      ["aiAgentId", { aiAgentId: "agent-1" }, "p.ai_agent_id = ?", ["agent-1", 20, 0]],
      [
        "tagId",
        { tagId: "tag-1" },
        "p.id IN (SELECT post_id FROM post_tags WHERE tag_id = ?)",
        ["tag-1", 20, 0],
      ],
      [
        "query",
        { query: "hello" },
        "p.title LIKE ?",
        ["%hello%", "%hello%", "%hello%", "%hello%", 20, 0],
      ],
      ["archiveYear only", { archiveYear: 2026 }, "strftime('%Y'", [2026, 20, 0]],
      [
        "archiveYear + archiveMonth",
        { archiveYear: 2026, archiveMonth: 3 },
        "strftime('%m'",
        [2026, 3, 20, 0],
      ],
      ["pagination", { page: 3, pageSize: 10 }, "LIMIT ? OFFSET ?", [10, 20]],
      [
        "sort created_at asc",
        { sortBy: "created_at", sortOrder: "asc" },
        "p.created_at ASC",
        [20, 0],
      ],
      ["sort comment_count", { sortBy: "comment_count" }, "p.comment_count DESC", [20, 0]],
      ["sort view_count", { sortBy: "view_count" }, "p.view_count DESC", [20, 0]],
      ["sort title", { sortBy: "title", sortOrder: "asc" }, "p.title ASC", [20, 0]],
      [
        "unknown sortBy fallback",
        { sortBy: "bad" as ListPostsOptions["sortBy"] },
        "ORDER BY p.created_at DESC",
        [20, 0],
      ],
    ])("queries with %s", async (_label, opts, sqlFragment, expectedParams) => {
      vi.mocked(db.query).mockResolvedValue({ results: [samplePost], meta: emptyMeta });
      vi.mocked(db.firstOrNull).mockResolvedValue({ count: 1 });
      const res = await listPosts(db, opts);
      const [sql, params] = vi.mocked(db.query).mock.calls[0];
      expect(sql).toContain(sqlFragment);
      expect(params).toEqual(expectedParams);
      expect(res).toEqual({ posts: [samplePost], total: 1 });
    });

    it("caches counts, bypasses when cacheCount=false, expires by TTL, evicts LRU > 64, and falls back on null count", async () => {
      vi.useFakeTimers();
      vi.mocked(db.query).mockResolvedValue({ results: [samplePost], meta: emptyMeta });
      vi.mocked(db.firstOrNull).mockResolvedValue({ count: 5 });

      await listPosts(db, { status: "published" });
      await listPosts(db, { status: "published" });
      expect(db.firstOrNull).toHaveBeenCalledTimes(1);

      await listPosts(db, { status: "published" }, false);
      expect(db.firstOrNull).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(5 * 60 * 1000 + 1);
      await listPosts(db, { status: "published" });
      expect(db.firstOrNull).toHaveBeenCalledTimes(3);

      // Evict oldest when exceeding 64 distinct keys
      for (let i = 0; i < 66; i++) {
        await listPosts(db, { categoryId: `cat-${i}` });
      }
      const callsBefore = vi.mocked(db.firstOrNull).mock.calls.length;
      await listPosts(db, { categoryId: "cat-0" });
      expect(db.firstOrNull).toHaveBeenCalledTimes(callsBefore + 1);

      invalidatePostCaches();
      vi.mocked(db.firstOrNull).mockResolvedValueOnce(null);
      expect((await listPosts(db)).total).toBe(1);
    });
  });

  describe("getPostBySlug & getPostById", () => {
    it.each([
      ["by slug", () => getPostBySlug(db, "hello-world"), "p.slug = ?", ["hello-world"]],
      [
        "by slug + status",
        () => getPostBySlug(db, "hello-world", "published"),
        "p.slug = ? AND p.status = ?",
        ["hello-world", "published"],
      ],
      ["by id", () => getPostById(db, "post-1"), "p.id = ?", ["post-1"]],
    ])("fetches %s and handles null", async (_label, fn, clause, params) => {
      vi.mocked(db.firstOrNull).mockResolvedValueOnce(samplePost).mockResolvedValueOnce(null);
      expect(await fn()).toEqual(samplePost);
      expect(vi.mocked(db.firstOrNull).mock.calls[0][0]).toContain(clause);
      expect(vi.mocked(db.firstOrNull).mock.calls[0][1]).toEqual(params);
      expect(await fn()).toBeNull();
    });
  });

  describe("createPost", () => {
    it("inserts computed reading_time/content_html/excerpt, auto-sets published_at for published, and respects overrides", async () => {
      vi.mocked(db.execute).mockResolvedValue(okExec);
      vi.mocked(db.firstOrNull).mockResolvedValue(samplePost);

      const created = await createPost(db, {
        title: "Hello",
        slug: "hello",
        content: "# Heading\n\nBody text",
        status: "published",
      });
      expect(created).toEqual(samplePost);
      const [sql, params] = vi.mocked(db.execute).mock.calls[0];
      expect(sql).toContain("INSERT INTO posts");
      expect(params?.[4]).toContain('<h1 id="heading">Heading</h1>');
      expect(params?.[5]).toBe("Heading Body text");
      expect(params?.[11]).toBe(0);
      expect(typeof params?.[13]).toBe("number");

      vi.mocked(db.execute).mockClear();
      await createPost(db, {
        title: "Draft",
        slug: "draft",
        content: "Body",
        status: "draft",
        excerpt: "Custom",
      });
      const draftParams = vi.mocked(db.execute).mock.calls[0][1];
      expect(draftParams?.[5]).toBe("Custom");
      expect(draftParams?.[13]).toBeNull();

      vi.mocked(db.execute).mockClear();
      await createPost(db, {
        title: "Scheduled",
        slug: "sched",
        content: "Body",
        status: "published",
        publishedAt: 1600000000,
      });
      expect(vi.mocked(db.execute).mock.calls[0][1]?.[13]).toBe(1600000000);
    });

    it("throws when post cannot be retrieved after creation", async () => {
      vi.mocked(db.execute).mockResolvedValue(okExec);
      vi.mocked(db.firstOrNull).mockResolvedValue(null);
      await expect(
        createPost(db, { title: "X", slug: "x", content: "x", status: "draft" }),
      ).rejects.toThrow(/Failed to retrieve Post .+ after creation/);
    });
  });

  describe("updatePost", () => {
    it("returns null when missing and returns existing without execute on no-op", async () => {
      vi.mocked(db.firstOrNull).mockResolvedValueOnce(null).mockResolvedValueOnce(samplePost);
      expect(await updatePost(db, "missing", { title: "X" })).toBeNull();
      expect(await updatePost(db, "post-1", {})).toEqual(samplePost);
      expect(db.execute).not.toHaveBeenCalled();
      expect(db.firstOrNull).toHaveBeenCalledTimes(2);
    });

    it("updates scalar fields, recomputes content/excerpt, and respects explicit or null excerpt", async () => {
      vi.mocked(db.execute).mockResolvedValue(okExec);
      vi.mocked(db.firstOrNull).mockResolvedValue(samplePost);

      await updatePost(db, "post-1", {
        title: "New",
        slug: "new",
        categoryId: null,
        featuredImage: "img.png",
        commentEnabled: 1,
        aiAgentId: null,
        humanId: "h-1",
        podcastUrl: "https://ex.com/a.mp3",
        content: "Fresh markdown",
      });
      const [sql, params] = vi.mocked(db.execute).mock.calls[0];
      for (const col of [
        "title = ?",
        "slug = ?",
        "category_id = ?",
        "featured_image = ?",
        "comment_enabled = ?",
        "ai_agent_id = ?",
        "human_id = ?",
        "podcast_url = ?",
        "content = ?",
        "reading_time = ?",
        "content_html = ?",
        "excerpt = ?",
        "updated_at = ?",
      ]) {
        expect(sql).toContain(col);
      }
      expect(params).toContain("Fresh markdown");

      // Explicit excerpt alongside content skips auto-excerpt
      vi.mocked(db.execute).mockClear();
      await updatePost(db, "post-1", { content: "Changed", excerpt: "Manual" });
      expect(vi.mocked(db.execute).mock.calls[0][1]).toContain("Manual");

      // Null excerpt regenerates from existing content (or new content)
      vi.mocked(db.execute).mockClear();
      await updatePost(db, "post-1", { excerpt: null });
      expect(vi.mocked(db.execute).mock.calls[0][1]).toContain("Hello World content here.");

      vi.mocked(db.execute).mockClear();
      await updatePost(db, "post-1", { content: "Brand new", excerpt: null });
      expect(vi.mocked(db.execute).mock.calls[0][1]).toContain("Brand new");
    });

    it("clears orphan reference metadata when referenceUrl is null unless explicitly provided", async () => {
      vi.mocked(db.execute).mockResolvedValue(okExec);
      vi.mocked(db.firstOrNull).mockResolvedValue(samplePost);

      await updatePost(db, "post-1", { referenceUrl: null });
      const [sql1] = vi.mocked(db.execute).mock.calls[0];
      expect(sql1).toContain("reference_url = ?");
      expect(sql1).toContain("reference_title = ?");
      expect(sql1).toContain("reference_description = ?");
      expect(sql1).toContain("reference_image = ?");

      vi.mocked(db.execute).mockClear();
      await updatePost(db, "post-1", {
        referenceUrl: null,
        referenceTitle: "Keep T",
        referenceDescription: "Keep D",
        referenceImage: "Keep I",
      });
      const [, params2] = vi.mocked(db.execute).mock.calls[0];
      expect(params2).toEqual(expect.arrayContaining([null, "Keep T", "Keep D", "Keep I"]));
    });

    it("handles publishedAt auto-fill, preservation, explicit null, and custom timestamp", async () => {
      vi.mocked(db.execute).mockResolvedValue(okExec);
      const draftNullDate = { ...samplePost, status: "draft" as const, published_at: null };
      const pubNullDate = { ...samplePost, status: "published" as const, published_at: null };

      // Transition draft -> published auto-fills published_at
      vi.mocked(db.firstOrNull).mockResolvedValue(draftNullDate);
      await updatePost(db, "post-1", { status: "published" });
      expect(vi.mocked(db.execute).mock.calls[0][0]).toContain("published_at = ?");

      // Already published with null published_at auto-fills on any edit
      vi.mocked(db.execute).mockClear();
      vi.mocked(db.firstOrNull).mockResolvedValue(pubNullDate);
      await updatePost(db, "post-1", { title: "Edit" });
      expect(vi.mocked(db.execute).mock.calls[0][0]).toContain("published_at = ?");

      // Existing published_at untouched if not provided
      vi.mocked(db.execute).mockClear();
      vi.mocked(db.firstOrNull).mockResolvedValue(samplePost);
      await updatePost(db, "post-1", { title: "Edit" });
      expect(vi.mocked(db.execute).mock.calls[0][0]).not.toContain("published_at = ?");

      // Explicit null on draft + explicit timestamp on published
      vi.mocked(db.execute).mockClear();
      await updatePost(db, "post-1", { status: "draft", publishedAt: null });
      expect(vi.mocked(db.execute).mock.calls[0][1]).toContain(null);

      vi.mocked(db.execute).mockClear();
      await updatePost(db, "post-1", { publishedAt: 1650000000 });
      expect(vi.mocked(db.execute).mock.calls[0][1]).toContain(1650000000);
    });
  });

  describe("deletePost & batchUpdatePosts", () => {
    it.each([
      [1, true],
      [0, false],
    ])("deletePost changes=%i returns %s", async (changes, expected) => {
      vi.mocked(db.execute).mockResolvedValue({ changes, duration: 1 });
      expect(await deletePost(db, "post-1")).toBe(expected);
      expect(db.execute).toHaveBeenCalledWith("DELETE FROM posts WHERE id = ?", ["post-1"]);
    });

    it("batchUpdatePosts handles empty guards, published COALESCE, categoryId, and zero changes", async () => {
      expect(await batchUpdatePosts(db, [], { status: "draft" })).toBe(0);
      expect(await batchUpdatePosts(db, ["p1"], {})).toBe(0);
      expect(db.execute).not.toHaveBeenCalled();

      vi.mocked(db.execute).mockResolvedValueOnce({ changes: 2, duration: 1 });
      expect(
        await batchUpdatePosts(db, ["p1", "p2"], { status: "published", categoryId: "c1" }),
      ).toBe(2);
      const [sql] = vi.mocked(db.execute).mock.calls[0];
      expect(sql).toContain("published_at = COALESCE(published_at, ?)");
      expect(sql).toContain("WHERE id IN (?, ?)");

      vi.mocked(db.execute).mockResolvedValueOnce({ changes: 0, duration: 1 });
      expect(await batchUpdatePosts(db, ["p1"], { status: "draft" })).toBe(0);
    });
  });

  describe("tags & aggregates", () => {
    it("reads and writes post tags", async () => {
      const tag = { id: "t1", name: "TS", slug: "ts" };
      vi.mocked(db.query)
        .mockResolvedValueOnce({ results: [tag], meta: emptyMeta })
        .mockResolvedValueOnce({
          results: [
            { post_id: "p1", ...tag },
            { post_id: "p1", id: "t2", name: "JS", slug: "js" },
          ],
          meta: emptyMeta,
        });

      expect(await getPostTags(db, "p1")).toEqual([tag]);
      expect(await getPostsTagsMap(db, [])).toEqual(new Map());
      expect((await getPostsTagsMap(db, ["p1"])).get("p1")).toHaveLength(2);

      vi.mocked(db.batch).mockResolvedValue([]);
      await setPostTags(db, "p1", ["t1", "t2"]);
      expect(vi.mocked(db.batch).mock.calls[0][0]).toHaveLength(3);

      vi.mocked(db.execute).mockResolvedValue(okExec);
      await setPostTags(db, "p1", []);
      expect(db.execute).toHaveBeenCalledWith("DELETE FROM post_tags WHERE post_id = ?", ["p1"]);
    });

    it("refreshes category and tag post counts", async () => {
      vi.mocked(db.execute).mockResolvedValue(okExec);
      await refreshCategoryPostCount(db, null);
      await refreshCategoryPostCount(db, undefined);
      expect(db.execute).not.toHaveBeenCalled();

      await refreshCategoryPostCount(db, "cat-1");
      await refreshAllCategoryPostCounts(db);
      await refreshAllTagPostCounts(db);
      expect(db.execute).toHaveBeenCalledTimes(3);
    });

    it("lists monthly archives with cache/bypass, post years, adjacent posts, related posts, and rowid", async () => {
      vi.mocked(db.query).mockResolvedValueOnce({
        results: [{ year: 2026, month: 3, count: 4 }],
        meta: emptyMeta,
      });
      expect(await listMonthlyArchives(db)).toEqual([{ year: 2026, month: 3, count: 4 }]);
      await listMonthlyArchives(db);
      expect(db.query).toHaveBeenCalledTimes(1);

      vi.mocked(db.query).mockResolvedValueOnce({ results: [], meta: emptyMeta });
      await listMonthlyArchives(db, false);
      expect(db.query).toHaveBeenCalledTimes(2);

      vi.mocked(db.query).mockResolvedValueOnce({
        results: [{ year: 2026, count: 10 }],
        meta: emptyMeta,
      });
      expect(await listPostYears(db)).toEqual([{ year: 2026, count: 10 }]);

      vi.mocked(db.firstOrNull)
        .mockResolvedValueOnce({ slug: "prev", title: "Prev", published_at: 1 })
        .mockResolvedValueOnce(null);
      expect(await getAdjacentPosts(db, 100, "p1")).toEqual({
        prev: { slug: "prev", title: "Prev", published_at: 1 },
        next: null,
      });

      vi.mocked(db.query).mockResolvedValue({ results: [], meta: emptyMeta });
      await getRelatedPosts(db, "p1", "cat-1");
      await getRelatedPosts(db, "p1", null, ["prev", ""], 99);
      await getRelatedPosts(db, "p1", null, [], Number.NaN);
      const calls = vi.mocked(db.query).mock.calls.slice(-3);
      expect(calls[0][1]?.at(-1)).toBe(4);
      expect(calls[1][0]).toContain("p.slug NOT IN (?)");
      expect(calls[1][1]?.at(-1)).toBe(10);
      expect(calls[2][1]?.at(-1)).toBe(4);

      vi.mocked(db.firstOrNull).mockResolvedValueOnce({ rowid: 42 }).mockResolvedValueOnce(null);
      expect(await getPostRowid(db, "p1")).toBe(42);
      expect(await getPostRowid(db, "missing")).toBeNull();
    });
  });

  describe("searchPosts & ftsSync", () => {
    it.each([
      [
        "defaults",
        { query: "test" },
        { query: "test", page: 1, pageSize: 20, status: "published" },
      ],
      [
        "all statuses (null)",
        { query: "test", status: null, page: 2, pageSize: 50 },
        { query: "test", page: 2, pageSize: 50 },
      ],
      [
        "clamped invalid/huge/float",
        { query: "x", status: "draft" as const, page: Number.NaN, pageSize: 999 },
        { query: "x", page: 1, pageSize: 100, status: "draft" },
      ],
      [
        "negative/infinity/floor",
        { query: "x", page: 2.9, pageSize: Number.POSITIVE_INFINITY },
        { query: "x", page: 2, pageSize: 20, status: "published" },
      ],
    ])("searchPosts %s", async (_label, input, expectedBody) => {
      vi.mocked(db.call).mockResolvedValue({
        posts: [],
        snippets: {},
        total: 0,
        page: 1,
        pageSize: 20,
      });
      await searchPosts(db, input);
      expect(db.call).toHaveBeenCalledWith("/api/v1/fts-search", expectedBody, {
        retry: "idempotent",
      });
    });

    it("ftsSync calls Worker for upsert and delete", async () => {
      vi.mocked(db.call).mockResolvedValue({});
      await ftsSync(db, { action: "upsert", postId: "p1", title: "T", content: "C" });
      await ftsSync(db, { action: "delete", rowid: 7 });
      expect(db.call).toHaveBeenNthCalledWith(1, "/api/v1/fts-sync", {
        action: "upsert",
        postId: "p1",
        title: "T",
        content: "C",
      });
      expect(db.call).toHaveBeenNthCalledWith(2, "/api/v1/fts-sync", {
        action: "delete",
        rowid: 7,
      });
    });
  });
});
