import { describe, it, expect, vi, beforeEach } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb, createMockPostWithAgent } from "@/data/core/test-utils";
import type { AiAgent, PostWithAgent } from "@/models/types";
import { authorPostEntity } from "./author-post";

vi.mock("@/data/entities/post", () => ({
  listPosts: vi.fn(),
  getPostById: vi.fn(),
  getPostBySlug: vi.fn(),
  getPostTags: vi.fn(),
}));

vi.mock("@/data/entities/ai-agent", () => ({
  getAiAgentById: vi.fn(),
}));

vi.mock("@/services/post-service", () => ({
  PostService: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));

import { listPosts, getPostById, getPostBySlug, getPostTags } from "@/data/entities/post";
import { getAiAgentById } from "@/data/entities/ai-agent";
import { PostService } from "@/services/post-service";

const sampleAgent: AiAgent = {
  id: "agent-1",
  name: "Claude Daily",
  slug: "claude-daily",
  description: "Daily journal",
  category_id: "cat-agent",
  avatar_version: null,
  created_at: 1700000000,
  updated_at: 1700000000,
};

const samplePost: PostWithAgent = createMockPostWithAgent({
  id: "post-1",
  slug: "test-post",
  status: "private",
  category_id: "cat-agent",
  ai_agent_id: "agent-1",
});

const otherPost: PostWithAgent = createMockPostWithAgent({
  ...samplePost,
  id: "post-other",
  ai_agent_id: "agent-other",
});

describe("authorPostEntity", () => {
  let db: Db;
  const dl = authorPostEntity.dataLayer;

  beforeEach(() => {
    db = createMockDb();
    vi.resetAllMocks();
    vi.mocked(getAiAgentById).mockResolvedValue(sampleAgent);
  });

  it.each([
    ["list {}", () => dl.list(db, {})],
    ["list undefined", () => dl.list(db, undefined)],
    ["getById {}", () => dl.getById(db, "post-1", {})],
    ["getById undefined", () => dl.getById(db, "post-1", undefined)],
    ["getBySlug {}", () => dl.getBySlug(db, "test-post", {})],
    ["getBySlug undefined", () => dl.getBySlug(db, "test-post", undefined)],
    ["create", () => dl.create(db, { title: "N", slug: "n", content: "c" })],
    ["update", () => dl.update(db, "post-1", { title: "U" })],
    ["delete {}", () => dl.delete(db, "post-1", {})],
    ["delete undefined", () => dl.delete(db, "post-1", undefined)],
  ])("requires author_id for %s", async (_label, invoke) => {
    await expect(invoke()).rejects.toThrow("author_id is required");
  });

  it("rejects unknown author_id", async () => {
    vi.mocked(getAiAgentById).mockResolvedValue(null);
    await expect(dl.list(db, { author_id: "missing" })).rejects.toThrow(
      "Author not found: missing",
    );
  });

  it("scopes list, getById, and getBySlug to the author", async () => {
    vi.mocked(listPosts).mockResolvedValue({ posts: [samplePost], total: 1 });
    expect(await dl.list(db, { author_id: "agent-1" })).toEqual({ items: [samplePost], total: 1 });
    expect(listPosts).toHaveBeenCalledWith(db, expect.objectContaining({ aiAgentId: "agent-1" }));

    vi.mocked(getPostById).mockResolvedValueOnce(samplePost).mockResolvedValueOnce(otherPost);
    expect(await dl.getById(db, "post-1", { author_id: "agent-1" })).toEqual(samplePost);
    expect(await dl.getById(db, "post-other", { author_id: "agent-1" })).toBeNull();

    vi.mocked(getPostBySlug).mockResolvedValueOnce(samplePost).mockResolvedValueOnce(otherPost);
    expect(await dl.getBySlug(db, "test-post", { author_id: "agent-1" })).toEqual(samplePost);
    expect(await dl.getBySlug(db, "test-post", { author_id: "agent-1" })).toBeNull();
  });

  it("forces private status, author category, and aiAgentId on create", async () => {
    vi.mocked(PostService.create).mockResolvedValue(samplePost);
    await dl.create(db, {
      author_id: "agent-1",
      title: "New",
      slug: "new",
      content: "C",
      categoryId: "cat-other",
      status: "published",
      aiAgentId: "agent-other",
    });
    expect(PostService.create).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ categoryId: "cat-agent", status: "private", aiAgentId: "agent-1" }),
    );
  });

  it("strips status on update and enforces ownership / immutability guards", async () => {
    vi.mocked(getPostById).mockResolvedValueOnce(samplePost);
    vi.mocked(PostService.update).mockResolvedValue(samplePost);
    await dl.update(db, "post-1", { author_id: "agent-1", title: "U", status: "published" });
    expect(vi.mocked(PostService.update).mock.calls[0][2]).toEqual({ title: "U" });

    await expect(
      dl.update(db, "post-1", { author_id: "agent-1", categoryId: "cat-other" }),
    ).rejects.toThrow("Cannot move post to different category");
    await expect(
      dl.update(db, "post-1", { author_id: "agent-1", aiAgentId: "agent-other" }),
    ).rejects.toThrow("Cannot reassign post to different author");

    vi.mocked(getPostById).mockResolvedValueOnce(otherPost);
    await expect(dl.update(db, "post-other", { author_id: "agent-1", title: "U" })).rejects.toThrow(
      "Post not found or access denied",
    );
  });

  it("verifies ownership before delete", async () => {
    vi.mocked(getPostById).mockResolvedValueOnce(otherPost).mockResolvedValueOnce(samplePost);
    vi.mocked(PostService.delete).mockResolvedValue(true);

    await expect(dl.delete(db, "post-other", { author_id: "agent-1" })).rejects.toThrow(
      "Post not found or access denied",
    );
    await dl.delete(db, "post-1", { author_id: "agent-1" });
    expect(PostService.delete).toHaveBeenCalledWith(db, "post-1");
  });

  it("wires hooks, constrained schemas, and disables extraTools", async () => {
    vi.mocked(getPostTags).mockResolvedValue([{ id: "t-1", name: "T", slug: "t" }]);
    expect(await authorPostEntity.hooks?.afterGet?.({ db }, samplePost)).toHaveProperty("tags");
    expect(
      authorPostEntity.hooks?.mapCreateInput?.({
        title: "T",
        tag_ids: ["t-1"],
        featured_image: "a.png",
      }),
    ).toEqual({ title: "T", tagIds: ["t-1"], featuredImage: "a.png" });
    expect(
      authorPostEntity.hooks?.mapUpdateInput?.({
        new_slug: "s",
        tag_ids: ["t-1"],
        featured_image: "b.png",
      }),
    ).toEqual({ slug: "s", tagIds: ["t-1"], featuredImage: "b.png" });

    for (const op of ["list", "get", "create", "update", "delete"] as const) {
      expect(authorPostEntity.schemas[op]).toHaveProperty("author_id");
    }
    for (const op of ["create", "update"] as const) {
      expect(authorPostEntity.schemas[op]).not.toHaveProperty("status");
      expect(authorPostEntity.schemas[op]).not.toHaveProperty("category_id");
    }
    expect(authorPostEntity.extraTools).toEqual([]);
  });
});
