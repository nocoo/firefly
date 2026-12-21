import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb, createMockPostWithAgent } from "@/data/core/test-utils";

vi.mock("@/data/entities/post", () => ({
  createPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
  getPostById: vi.fn(),
  setPostTags: vi.fn(),
  batchUpdatePosts: vi.fn(),
  refreshCategoryPostCount: vi.fn(),
  refreshAllCategoryPostCounts: vi.fn(),
  refreshAllTagPostCounts: vi.fn(),
  invalidatePostCaches: vi.fn(),
  getPostRowid: vi.fn(),
  ftsSync: vi.fn(),
}));
vi.mock("@/data/entities/category", () => ({ invalidateCategoryCache: vi.fn() }));
vi.mock("@/data/entities/tag", () => ({ invalidateTagCache: vi.fn() }));
vi.mock("@/data/entities/human", () => ({ getDefaultHumanIdUncached: vi.fn() }));

import {
  batchUpdatePosts,
  createPost,
  deletePost,
  ftsSync,
  getPostById,
  getPostRowid,
  invalidatePostCaches,
  refreshAllCategoryPostCounts,
  refreshAllTagPostCounts,
  refreshCategoryPostCount,
  setPostTags,
  updatePost,
} from "@/data/entities/post";
import { invalidateCategoryCache } from "@/data/entities/category";
import { invalidateTagCache } from "@/data/entities/tag";
import { getDefaultHumanIdUncached } from "@/data/entities/human";
import {
  assertValidPodcastUrlInput,
  PostAttributionError,
  PostFieldValidationError,
  PostService,
} from "./post-service";

const samplePost = createMockPostWithAgent({
  id: "post-1",
  title: "Hello World",
  slug: "hello-world",
  content: "# Hello",
  content_html: "<h1>Hello</h1>",
  excerpt: "Hello",
  status: "published",
  category_id: "cat-1",
  category_name: "Tech",
  category_slug: "tech",
});

describe("PostService", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
    vi.clearAllMocks();
    vi.mocked(getDefaultHumanIdUncached).mockResolvedValue("human-default");
  });

  describe("create", () => {
    it("creates post, sets tags, refreshes counts/caches, and syncs FTS", async () => {
      vi.mocked(createPost).mockResolvedValue(samplePost);
      const res = await PostService.create(db, {
        title: "Hello World",
        slug: "hello-world",
        content: "# Hello",
        status: "published",
        categoryId: "cat-1",
        tagIds: ["t1", "t2"],
      });
      expect(res.title).toBe("Hello World");
      expect(setPostTags).toHaveBeenCalledWith(db, "post-1", ["t1", "t2"]);
      expect(refreshCategoryPostCount).toHaveBeenCalledWith(db, "cat-1");
      expect(refreshAllTagPostCounts).toHaveBeenCalledWith(db);
      expect(invalidateCategoryCache).toHaveBeenCalled();
      expect(invalidateTagCache).toHaveBeenCalled();
      expect(invalidatePostCaches).toHaveBeenCalled();
    });

    it("skips tags/category when omitted and normalizes null excerpt in FTS", async () => {
      vi.mocked(createPost).mockResolvedValue({ ...samplePost, category_id: null, excerpt: null });
      await PostService.create(db, { title: "T", slug: "t", content: "C", status: "draft" });
      expect(setPostTags).not.toHaveBeenCalled();
      expect(refreshCategoryPostCount).not.toHaveBeenCalled();
      expect(ftsSync).toHaveBeenCalledWith(db, {
        action: "upsert",
        postId: "post-1",
        title: "T",
        content: "C",
        excerpt: undefined,
      });
    });

    it("logs and continues when secondary effect fails (D6)", async () => {
      vi.mocked(createPost).mockResolvedValue(samplePost);
      vi.mocked(setPostTags).mockRejectedValueOnce(new Error("tag failure"));
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(
        (
          await PostService.create(db, {
            title: "T",
            slug: "t",
            content: "C",
            status: "published",
            tagIds: ["t1"],
          })
        ).title,
      ).toBe("Hello World");
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it.each([
      [{}, "human-default", undefined],
      [{ humanId: "human-selected" }, "human-selected", undefined],
      [{ aiAgentId: "agent-1" }, undefined, "agent-1"],
    ])("resolves attribution for %j", async (attr, humanId, aiAgentId) => {
      vi.mocked(createPost).mockResolvedValue(samplePost);
      await PostService.create(db, {
        title: "T",
        slug: "t",
        content: "C",
        status: "draft",
        ...attr,
      });
      expect(createPost).toHaveBeenCalledWith(db, expect.objectContaining({ humanId, aiAgentId }));
    });

    it("rejects both human+agent or missing default human", async () => {
      await expect(
        PostService.create(db, {
          title: "T",
          slug: "t",
          content: "C",
          status: "draft",
          humanId: "h1",
          aiAgentId: "a1",
        }),
      ).rejects.toBeInstanceOf(PostAttributionError);

      vi.mocked(getDefaultHumanIdUncached).mockResolvedValueOnce(null);
      await expect(
        PostService.create(db, { title: "T", slug: "t", content: "C", status: "draft" }),
      ).rejects.toThrow("Default human is not configured");
    });
  });

  describe("update", () => {
    it("returns null when post does not exist", async () => {
      vi.mocked(getPostById).mockResolvedValue(null);
      expect(await PostService.update(db, "nope", { title: "X" })).toBeNull();
      expect(updatePost).not.toHaveBeenCalled();
    });

    it("refreshes old+new categories (including null) without duplicate refreshes on status change", async () => {
      vi.mocked(getPostById).mockResolvedValue({ ...samplePost, status: "draft" });
      vi.mocked(updatePost).mockResolvedValue({ ...samplePost, category_id: null, excerpt: null });
      await PostService.update(db, "post-1", {
        status: "published",
        categoryId: null,
        tagIds: ["t1"],
      });
      expect(refreshCategoryPostCount).toHaveBeenCalledTimes(2);
      expect(refreshCategoryPostCount).toHaveBeenCalledWith(db, "cat-1");
      expect(refreshCategoryPostCount).toHaveBeenCalledWith(db, null);
      expect(refreshAllTagPostCounts).toHaveBeenCalledTimes(1);
      expect(ftsSync).toHaveBeenCalledWith(db, expect.objectContaining({ excerpt: undefined }));
    });

    it("refreshes tags and category when only status changes; skips when nothing changes", async () => {
      vi.mocked(getPostById).mockResolvedValue({ ...samplePost, status: "draft" });
      vi.mocked(updatePost).mockResolvedValue(samplePost);
      await PostService.update(db, "post-1", { status: "published" });
      expect(refreshAllTagPostCounts).toHaveBeenCalledTimes(1);
      expect(refreshCategoryPostCount).toHaveBeenCalledWith(db, "cat-1");

      vi.clearAllMocks();
      vi.mocked(getPostById).mockResolvedValue(samplePost);
      vi.mocked(updatePost).mockResolvedValue(null);
      expect(await PostService.update(db, "post-1", { title: "Same" })).toBeNull();
      expect(refreshCategoryPostCount).not.toHaveBeenCalled();
      expect(ftsSync).not.toHaveBeenCalled();
    });

    it.each([
      [{ human_id: null, ai_agent_id: "a1" }, { aiAgentId: null }, "human-default", null],
      [{ human_id: null, ai_agent_id: "a1" }, { humanId: null }, "human-default", null],
      [{ human_id: "h1", ai_agent_id: null }, { aiAgentId: "a9" }, null, "a9"],
      [{ human_id: null, ai_agent_id: "a1" }, { humanId: "h2" }, "h2", null],
      [{ human_id: null, ai_agent_id: null }, { title: "X" }, "human-default", null],
    ])("resolves update attribution %j + %j", async (existingAttr, input, humanId, aiAgentId) => {
      vi.mocked(getPostById).mockResolvedValue({ ...samplePost, ...existingAttr });
      vi.mocked(updatePost).mockResolvedValue(samplePost);
      await PostService.update(db, "post-1", input);
      expect(updatePost).toHaveBeenCalledWith(
        db,
        "post-1",
        expect.objectContaining({ humanId, aiAgentId }),
      );
    });

    it("rejects both human and agent on update", async () => {
      vi.mocked(getPostById).mockResolvedValue(samplePost);
      await expect(
        PostService.update(db, "post-1", { humanId: "h1", aiAgentId: "a1" }),
      ).rejects.toBeInstanceOf(PostAttributionError);
    });
  });

  describe("delete & batchUpdate", () => {
    it("deletes post, refreshes counts, and syncs FTS delete when rowid exists", async () => {
      vi.mocked(getPostById).mockResolvedValue(samplePost);
      vi.mocked(getPostRowid).mockResolvedValue(42);
      vi.mocked(deletePost).mockResolvedValue(true);
      expect(await PostService.delete(db, "post-1")).toBe(true);
      expect(refreshCategoryPostCount).toHaveBeenCalledWith(db, "cat-1");
      expect(ftsSync).toHaveBeenCalledWith(db, { action: "delete", rowid: 42 });

      vi.clearAllMocks();
      vi.mocked(getPostById).mockResolvedValue({ ...samplePost, category_id: null });
      vi.mocked(getPostRowid).mockResolvedValue(null);
      vi.mocked(deletePost).mockResolvedValue(true);
      await PostService.delete(db, "post-1");
      expect(refreshCategoryPostCount).not.toHaveBeenCalled();
      expect(ftsSync).not.toHaveBeenCalled();

      vi.mocked(deletePost).mockResolvedValue(false);
      expect(await PostService.delete(db, "nope")).toBe(false);
    });

    it("batchUpdate refreshes all category and tag counts", async () => {
      vi.mocked(batchUpdatePosts).mockResolvedValue(3);
      expect(await PostService.batchUpdate(db, ["p1", "p2", "p3"], { status: "published" })).toBe(
        3,
      );
      expect(refreshAllCategoryPostCounts).toHaveBeenCalledWith(db);
      expect(refreshAllTagPostCounts).toHaveBeenCalledWith(db);
      expect(invalidatePostCaches).toHaveBeenCalled();
    });

    it("assertValidPodcastUrlInput allows empty/his.fm URLs and rejects invalid URLs", () => {
      const ok = "https://his.fm/episodes/manager-notes/same-mindset-makes-expansion-pointless";
      for (const v of [undefined, null, ok])
        expect(() => assertValidPodcastUrlInput(v)).not.toThrow();
      expect(() => assertValidPodcastUrlInput("https://example.com/a/b")).toThrow(
        PostFieldValidationError,
      );
    });
  });
});
