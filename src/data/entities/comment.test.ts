import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { Comment } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import { buildCommentTree, createComment, deleteComment, listCommentsByPost } from "./comment";

const makeComment = (overrides: Partial<Comment> = {}): Comment => ({
  id: "c1",
  post_id: "post-1",
  parent_id: null,
  author_name: "Alice",
  author_email: "alice@example.com",
  author_url: null,
  content: "Great post!",
  wp_id: null,
  created_at: 100,
  ...overrides,
});

describe("comment entity", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("lists comments for a post ordered by created_at ASC", async () => {
    const c1 = makeComment();
    vi.mocked(db.query).mockResolvedValue({ results: [c1], meta: { changes: 0, duration: 1 } });
    expect(await listCommentsByPost(db, "post-1")).toEqual([c1]);
    expect(db.query).toHaveBeenCalledWith(
      "SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC",
      ["post-1"],
    );
  });

  it("builds nested comment trees regardless of order and promotes orphans to roots", () => {
    expect(buildCommentTree([])).toEqual([]);
    const c1 = makeComment({ id: "c1", parent_id: null });
    const c2 = makeComment({ id: "c2", parent_id: "c1" });
    const c3 = makeComment({ id: "c3", parent_id: "c2" });
    const orphan = makeComment({ id: "c4", parent_id: "missing" });

    const tree = buildCommentTree([c3, c1, orphan, c2]);
    expect(tree.map((n) => n.id)).toEqual(["c1", "c4"]);
    expect(tree[0].children[0].id).toBe("c2");
    expect(tree[0].children[0].children[0].id).toBe("c3");
  });

  it("creates top-level and threaded comments and increments post comment_count", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    const top = await createComment(db, {
      postId: "post-1",
      authorName: "Zheng",
      content: "Nice.",
    });
    expect(top.parent_id).toBeNull();
    expect(top.author_email).toBeNull();
    expect(db.execute).toHaveBeenCalledTimes(2);
    expect(vi.mocked(db.execute).mock.calls[1][1]).toEqual(["post-1"]);

    const reply = await createComment(db, {
      postId: "post-1",
      authorName: "Friend",
      content: "Reply",
      parentId: "c1",
      authorEmail: "x@y.com",
      authorUrl: "https://example.com",
    });
    expect(reply).toMatchObject({
      parent_id: "c1",
      author_email: "x@y.com",
      author_url: "https://example.com",
    });
  });

  it("deletes comments, counts subtrees in JS without CTE (cycle-safe), and handles missing", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(null);
    expect(await deleteComment(db, "missing")).toBe(false);
    expect(db.execute).not.toHaveBeenCalled();

    const c1 = makeComment();
    vi.mocked(db.firstOrNull).mockResolvedValue(c1);
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.query).mockResolvedValueOnce({
      results: [
        { id: "c1", parent_id: "c3" }, // cycle back-edge exercises seen.has(kid)
        { id: "c2", parent_id: "c1" },
        { id: "c3", parent_id: "c2" },
        { id: "c4", parent_id: "c1" },
        { id: "c5", parent_id: null },
      ],
      meta: { changes: 0, duration: 0 },
    });

    expect(await deleteComment(db, "c1")).toBe(true);
    const [selectSql] = vi.mocked(db.query).mock.calls[0];
    expect(selectSql).toMatch(/^\s*SELECT\b/i);
    expect(selectSql).not.toMatch(/\bWITH\b/i);
    expect(vi.mocked(db.execute).mock.calls[0][1]).toEqual(["c1"]);
    expect(vi.mocked(db.execute).mock.calls[1][1]).toEqual([4, "post-1"]);
  });
});
