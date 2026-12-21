import { describe, it, expect, vi, beforeEach } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { Post, PostWithAgent } from "@/models/types";
import { createMockDb, createMockPostWithAgent } from "@/data/core/test-utils";
import { POST_EXPORT_FORMATS, renderPostExport } from "@/lib/post-export";
import { createCrudHandlers, type ToolContext } from "../framework";
import { postEntity } from "./post";

vi.mock("@/data/entities/post", () => ({
  listPosts: vi.fn(),
  getPostById: vi.fn(),
  getPostBySlug: vi.fn(),
  getPostTags: vi.fn(),
}));
vi.mock("@/services/post-service", () => ({
  PostService: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/services/ai", () => ({ generateExcerpt: vi.fn(), summarizeUnfurl: vi.fn() }));
vi.mock("@/services/unfurl", () => ({
  unfurlUrl: vi.fn(),
  UnfurlError: class UnfurlError extends Error {
    constructor(
      message: string,
      public statusCode: number,
    ) {
      super(message);
      this.name = "UnfurlError";
    }
  },
}));

import { listPosts, getPostById, getPostBySlug, getPostTags } from "@/data/entities/post";
import { PostService } from "@/services/post-service";
import { generateExcerpt, summarizeUnfurl } from "@/services/ai";
import { unfurlUrl, UnfurlError } from "@/services/unfurl";

const parse = (r: CallToolResult) => JSON.parse((r.content[0] as { text: string }).text);
const expectErr = (r: CallToolResult, sub: string) => {
  expect(r.isError).toBe(true);
  expect((r.content[0] as { text: string }).text).toContain(sub);
};

const samplePost: PostWithAgent = createMockPostWithAgent({
  id: "post-1",
  title: "Test Post",
  slug: "test-post",
  content: "# Hello",
  content_html: "<h1>Hello</h1>",
  excerpt: "Hello",
});
const rawUnfurl = (overrides = {}) => ({
  url: "https://example.com",
  ogTitle: "Example",
  ogDescription: "Desc",
  ogImage: "img.png",
  pageTitle: "Page",
  readmeImage: null,
  bodyText: "text",
  ...overrides,
});
const extraTool = (name: string) => postEntity.extraTools!.find((t) => t.name === name)!;

describe("postEntity", () => {
  let ctx: ToolContext;
  let handlers: ReturnType<typeof createCrudHandlers<Post>>;

  beforeEach(() => {
    ctx = { db: createMockDb() };
    handlers = createCrudHandlers(postEntity);
    vi.resetAllMocks();
  });

  it.each([
    ["https://his.fm/episodes/manager-notes/reorg", true],
    [null, true],
    [undefined, true],
    ["https://example.com/a/b", false],
  ])("podcast_url schema validates %s -> %s", (podcast_url, valid) => {
    const schema = z.object({ podcast_url: postEntity.schemas.create.podcast_url });
    expect(schema.safeParse(podcast_url === undefined ? {} : { podcast_url }).success).toBe(valid);
  });

  it("lists with projection, include groups, filters, and default pagination", async () => {
    vi.mocked(listPosts).mockResolvedValue({ posts: [samplePost], total: 1 });

    expect(parse(await handlers.handleList(ctx, {})).posts[0]).not.toHaveProperty("content");
    expect(parse(await handlers.handleList(ctx, { include: ["content"] })).posts[0]).toMatchObject({
      content: "# Hello",
    });
    expect(parse(await handlers.handleList(ctx, { include: ["full"] })).posts[0]).toHaveProperty(
      "content_html",
    );

    await handlers.handleList(ctx, {
      status: "draft",
      category_id: "cat-1",
      page: 2,
      page_size: 10,
    });
    expect(listPosts).toHaveBeenLastCalledWith(
      ctx.db,
      expect.objectContaining({ status: "draft", categoryId: "cat-1", page: 2, pageSize: 10 }),
    );

    await postEntity.dataLayer.list(ctx.db, undefined);
    expect(listPosts).toHaveBeenLastCalledWith(
      ctx.db,
      expect.objectContaining({ page: 1, pageSize: 20 }),
    );
  });

  it("enriches get with tags, maps create/update snake_case fields, and deletes via PostService", async () => {
    const tags = [{ id: "tag-1", name: "TS", slug: "ts" }];
    vi.mocked(getPostBySlug).mockResolvedValue(samplePost);
    vi.mocked(getPostById).mockResolvedValue(samplePost);
    vi.mocked(getPostTags).mockResolvedValue(tags);
    vi.mocked(PostService.create).mockResolvedValue(samplePost);
    vi.mocked(PostService.update).mockResolvedValue(samplePost);
    vi.mocked(PostService.delete).mockResolvedValue(true);

    expect(parse(await handlers.handleGet(ctx, { slug: "test-post" })).tags).toEqual(tags);
    expect(parse(await handlers.handleGet(ctx, { id: "post-1" })).title).toBe("Test Post");

    const episode = "https://his.fm/episodes/manager-notes/reorg";
    await handlers.handleCreate(ctx, {
      title: "New",
      slug: "new",
      content: "body",
      tag_ids: ["t1"],
      category_id: "c1",
      featured_image: "a.png",
      published_at: 123,
      ai_agent_id: "ag1",
      human_id: "h1",
      podcast_url: episode,
    });
    expect(PostService.create).toHaveBeenCalledWith(ctx.db, {
      title: "New",
      slug: "new",
      content: "body",
      tagIds: ["t1"],
      categoryId: "c1",
      featuredImage: "a.png",
      publishedAt: 123,
      aiAgentId: "ag1",
      humanId: "h1",
      podcastUrl: episode,
    });

    await handlers.handleUpdate(ctx, {
      slug: "test-post",
      new_slug: "v2",
      tag_ids: ["t2"],
      category_id: null,
      featured_image: null,
      published_at: null,
      reference_url: "https://example.com/ref",
      reference_title: "Ref",
      reference_description: null,
      reference_image: "c.png",
      ai_agent_id: "ag2",
      human_id: null,
      podcast_url: null,
    });
    expect(PostService.update).toHaveBeenCalledWith(ctx.db, "post-1", {
      slug: "v2",
      tagIds: ["t2"],
      categoryId: null,
      featuredImage: null,
      publishedAt: null,
      referenceUrl: "https://example.com/ref",
      referenceTitle: "Ref",
      referenceDescription: null,
      referenceImage: "c.png",
      aiAgentId: "ag2",
      humanId: null,
      podcastUrl: null,
    });

    expect(parse(await handlers.handleDelete(ctx, { slug: "test-post" }))).toEqual({
      deleted: true,
    });
    expect(PostService.delete).toHaveBeenCalledWith(ctx.db, "post-1");
  });

  describe("export_post", () => {
    const tool = extraTool("export_post");

    it("exports wechat and website (UTC month, cover, images, undated)", async () => {
      expect(tool.description).toContain(`Supported formats: ${POST_EXPORT_FORMATS.join(", ")}.`);
      vi.mocked(getPostById).mockResolvedValue(samplePost);
      vi.mocked(getPostBySlug).mockResolvedValue(samplePost);
      for (const id of [{ id: "post-1" }, { slug: "test-post" }]) {
        expect(parse(await tool.handler(ctx, { ...id, format: "wechat" }))).toEqual({
          id: "post-1",
          slug: "test-post",
          format: "wechat",
          html: renderPostExport(samplePost, "wechat").html,
        });
      }

      vi.mocked(getPostById).mockResolvedValueOnce({
        ...samplePost,
        slug: "example-post",
        title: "Example post",
        published_at: Date.parse("2026-03-31T23:30:00Z") / 1000,
        featured_image: "/cover.png",
        content:
          "# Intro\n\nRead [source](https://example.com).\n\n![Diagram](/images/diagram.png)",
      });
      expect(parse(await tool.handler(ctx, { id: "post-1", format: "website" }))).toEqual({
        id: "post-1",
        slug: "example-post",
        format: "website",
        title: "Example post",
        url: "https://lizheng.blog/2026/03/example-post",
        cover: "https://lizheng.blog/cover.png",
        html: '<h2>Intro</h2>\n<p>Read <a href="https://example.com/">source</a>.</p>\n<p>[图片 1]</p>',
        images: [
          { index: 1, url: "https://lizheng.blog/images/diagram.png", alt: "Diagram", position: 2 },
        ],
      });

      for (const cover of [null, "https://assets.example.com/cover.png"]) {
        vi.mocked(getPostById).mockResolvedValueOnce({
          ...samplePost,
          published_at: null,
          featured_image: cover,
          content: "",
        });
        expect(parse(await tool.handler(ctx, { id: "post-1", format: "website" }))).toMatchObject({
          url: "https://lizheng.blog/test-post",
          cover,
          html: "",
          images: [],
        });
      }
      expect(PostService.update).not.toHaveBeenCalled();
    });

    it.each([
      [{ format: "wechat" }, "required"],
      [{ id: "post-1", slug: "test-post", format: "wechat" }, "not both"],
      [{ id: "missing", format: "wechat" }, "not found"],
      [{ id: "post-1", format: "html" }, "Unsupported export format"],
      [{ id: "post-1" }, "Unsupported export format"],
    ])("rejects invalid export args %o", async (args, msg) => {
      vi.mocked(getPostById).mockResolvedValue(null);
      expectErr(await tool.handler(ctx, args), msg);
    });
  });

  describe("generate_excerpt", () => {
    const tool = extraTool("generate_excerpt");

    it.each([{ slug: "test-post" }, { id: "post-1" }])("generates and saves by %o", async (id) => {
      vi.mocked(getPostBySlug).mockResolvedValue(samplePost);
      vi.mocked(getPostById).mockResolvedValue(samplePost);
      vi.mocked(generateExcerpt).mockResolvedValue("AI excerpt");
      vi.mocked(PostService.update).mockResolvedValue(samplePost);
      expect(parse(await tool.handler(ctx, id))).toEqual({
        slug: "test-post",
        excerpt: "AI excerpt",
        saved: true,
      });
      expect(PostService.update).toHaveBeenCalledWith(ctx.db, "post-1", { excerpt: "AI excerpt" });
    });

    it.each([
      [null, undefined, "Post not found: missing"],
      [samplePost, new Error("AI not configured"), "AI provider not configured"],
      [samplePost, new Error("API timeout"), "Excerpt generation failed: API timeout"],
      [samplePost, "gateway down", "Excerpt generation failed: gateway down"],
    ])("handles error -> %s", async (post, err, expected) => {
      vi.mocked(getPostBySlug).mockResolvedValue(post);
      if (err !== undefined) vi.mocked(generateExcerpt).mockRejectedValue(err);
      expectErr(await tool.handler(ctx, { slug: post ? "test-post" : "missing" }), expected);
    });
  });

  describe("unfurl_reference", () => {
    const tool = extraTool("unfurl_reference");

    it("supports preview mode (AI + fallback chain) and save mode (post reference_url)", async () => {
      vi.mocked(unfurlUrl).mockResolvedValueOnce(rawUnfurl());
      vi.mocked(summarizeUnfurl).mockResolvedValueOnce({
        title: "AI Title",
        description: "AI Desc",
      });
      const preview = parse(await tool.handler(ctx, { url: "https://example.com" }));
      expect(preview).toMatchObject({
        title: "AI Title",
        description: "AI Desc",
        ai_enhanced: true,
      });
      expect(preview).not.toHaveProperty("saved");
      expect(PostService.update).not.toHaveBeenCalled();

      vi.mocked(unfurlUrl).mockResolvedValueOnce(
        rawUnfurl({
          url: "https://bare.com",
          ogTitle: null,
          ogDescription: null,
          ogImage: null,
          pageTitle: null,
          readmeImage: "r.png",
        }),
      );
      vi.mocked(summarizeUnfurl).mockResolvedValueOnce(null);
      expect(parse(await tool.handler(ctx, { url: "https://bare.com" }))).toMatchObject({
        title: "bare.com",
        description: "",
        image: "r.png",
        ai_enhanced: false,
      });

      const withRef = { ...samplePost, reference_url: "https://saved.com" };
      vi.mocked(getPostById).mockResolvedValue(withRef);
      vi.mocked(unfurlUrl).mockResolvedValueOnce(
        rawUnfurl({ url: "https://saved.com", ogTitle: null, ogImage: null }),
      );
      vi.mocked(summarizeUnfurl).mockResolvedValueOnce(null);
      vi.mocked(PostService.update).mockResolvedValue(withRef);
      expect(parse(await tool.handler(ctx, { id: "post-1" }))).toMatchObject({
        slug: "test-post",
        title: "Page",
        image: null,
        saved: true,
      });
      expect(PostService.update).toHaveBeenCalledWith(ctx.db, "post-1", {
        referenceUrl: "https://saved.com",
        referenceTitle: "Page",
        referenceDescription: "Desc",
        referenceImage: null,
      });
    });

    it.each([
      [{}, "Either url or slug is required"],
      [{ id: "post-1", slug: "test-post" }, "not both"],
      [{ slug: "missing" }, "Post not found: missing"],
      [{ slug: "test-post" }, "No reference URL on post and no url provided"],
    ])("validates inputs %o -> %s", async (args, expected) => {
      vi.mocked(getPostBySlug).mockImplementation(async (_db, s) =>
        s === "test-post" ? samplePost : null,
      );
      expectErr(await tool.handler(ctx, args), expected);
      expect(unfurlUrl).not.toHaveBeenCalled();
    });

    it.each([
      [new UnfurlError("403 Forbidden", 403), "403 Forbidden"],
      [new Error("DNS failure"), "Unfurl failed: DNS failure"],
      [42, "Unfurl failed: 42"],
    ])("handles unfurl failure %o", async (err, expected) => {
      vi.mocked(unfurlUrl).mockRejectedValue(err);
      expectErr(await tool.handler(ctx, { url: "https://fail.com" }), expected);
    });
  });
});
