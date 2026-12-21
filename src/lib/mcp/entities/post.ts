import { z } from "zod";
import type { Post, PostStatus } from "@/models/types";
import type { Db } from "@/lib/db";
import { listPosts, getPostById, getPostBySlug, getPostTags } from "@/data/entities/post";
import { PostService } from "@/services/post-service";
import { generateExcerpt, summarizeUnfurl } from "@/services/ai";
import { unfurlUrl, UnfurlError } from "@/services/unfurl";
import { POST_EXPORT_FORMATS, POST_EXPORT_SITE_URL, renderPostExport } from "@/lib/post-export";
import { postPath } from "@/lib/seo";
import { absoluteWebsiteImageUrl } from "@/lib/website/formatter";
import { validatePodcastEpisodeUrl } from "@/lib/hisfm/podcast-url";
import {
  ok,
  error,
  renameKeys,
  resolveIdOrSlug,
  type EntityConfig,
  type EntityHooks,
  type ProjectionConfig,
  type ToolContext,
} from "../framework";

const statusEnum = z.enum(["draft", "published", "private", "archived"]);

const podcastUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .superRefine((val, ctx) => {
    if (val == null) return;
    const message = validatePodcastEpisodeUrl(val);
    if (message) ctx.addIssue({ code: "custom", message });
  });

export const POST_PROJECTION: ProjectionConfig = {
  omit: [
    "content",
    "content_html",
    "wp_id",
    "wp_permalink",
    "comment_enabled",
    "reference_description",
    "reference_image",
  ],
  groups: {
    content: ["content"],
    content_html: ["content_html"],
    wp: ["wp_id", "wp_permalink"],
    comment_enabled: ["comment_enabled"],
    reference_detail: ["reference_description", "reference_image"],
  },
};

export const POST_LIST_BASE = {
  status: statusEnum.optional(),
  query: z.string().optional(),
  page: z.number().optional(),
  page_size: z.number().min(1).max(100).optional(),
};

export const POST_CREATE_BASE = {
  title: z.string(),
  slug: z.string(),
  content: z.string(),
  excerpt: z.string().optional(),
  tag_ids: z.array(z.string()).optional(),
  featured_image: z.string().optional(),
};

export const POST_UPDATE_BASE = {
  title: z.string().optional(),
  new_slug: z.string().optional(),
  content: z.string().optional(),
  excerpt: z.string().nullable().optional(),
  tag_ids: z.array(z.string()).optional(),
  featured_image: z.string().nullable().optional(),
};

export async function listPostsPaged(
  db: Db,
  opts: unknown,
  forcedAiAgentId?: string,
): Promise<{ items: Post[]; total: number }> {
  const o = (opts ?? {}) as Record<string, unknown>;
  const result = await listPosts(db, {
    status: o.status as PostStatus | undefined,
    categoryId: forcedAiAgentId ? undefined : (o.category_id as string | undefined),
    tagId: forcedAiAgentId ? undefined : (o.tag_id as string | undefined),
    aiAgentId: forcedAiAgentId ?? (o.ai_agent_id as string | undefined),
    query: o.query as string | undefined,
    page: (o.page as number) ?? 1,
    pageSize: (o.page_size as number) ?? 20,
  });
  return { items: result.posts, total: result.total };
}

export const postAfterGet: NonNullable<EntityHooks<Post>["afterGet"]> = async (ctx, post) => ({
  ...post,
  tags: await getPostTags(ctx.db, post.id),
});

const POST_CREATE_KEYS: Record<string, string> = {
  tag_ids: "tagIds",
  category_id: "categoryId",
  featured_image: "featuredImage",
  published_at: "publishedAt",
  ai_agent_id: "aiAgentId",
  human_id: "humanId",
  podcast_url: "podcastUrl",
};

const POST_UPDATE_KEYS: Record<string, string> = {
  ...POST_CREATE_KEYS,
  new_slug: "slug",
  reference_url: "referenceUrl",
  reference_title: "referenceTitle",
  reference_description: "referenceDescription",
  reference_image: "referenceImage",
};

async function handleUnfurlReference(ctx: ToolContext, args: Record<string, unknown>) {
  const id = args.id as string | undefined;
  const slug = args.slug as string | undefined;
  let url = args.url as string | undefined;
  let target: Post | null = null;

  if (id || slug) {
    const resolved = await resolveIdOrSlug(
      ctx.db,
      { id, slug },
      getPostById,
      getPostBySlug,
      "Post",
    );
    if ("error" in resolved) return error(resolved.error);
    target = resolved;
    url ??= resolved.reference_url ?? undefined;
    if (!url) return error("No reference URL on post and no url provided.");
  } else if (!url) {
    return error("Either url or slug is required.");
  }

  try {
    const raw = await unfurlUrl(url);
    const ai = await summarizeUnfurl(raw.ogTitle, raw.ogDescription, raw.bodyText);
    const title = ai?.title ?? raw.ogTitle ?? raw.pageTitle ?? new URL(url).hostname;
    const description = ai?.description ?? raw.ogDescription ?? "";
    const image = raw.ogImage ?? raw.readmeImage ?? null;
    const meta = { url, title, description, image, ai_enhanced: ai !== null };

    if (target) {
      await PostService.update(ctx.db, target.id, {
        referenceUrl: url,
        referenceTitle: title,
        referenceDescription: description,
        referenceImage: image,
      });
      return ok({ slug: target.slug, ...meta, saved: true });
    }
    return ok(meta);
  } catch (err) {
    if (err instanceof UnfurlError) return error(err.message);
    return error(`Unfurl failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export const postEntity: EntityConfig<Post> = {
  name: "post",
  display: "Post",
  dataLayer: {
    list: (db, opts) => listPostsPaged(db, opts),
    getById: (db, id) => getPostById(db, id),
    getBySlug: (db, slug) => getPostBySlug(db, slug),
    create: (db, input) => PostService.create(db, input),
    update: (db, id, input) => PostService.update(db, id, input),
    delete: (db, id) => PostService.delete(db, id),
  },
  schemas: {
    list: {
      ...POST_LIST_BASE,
      category_id: z.string().optional(),
      tag_id: z.string().optional(),
      ai_agent_id: z.string().optional().describe("Filter by AI author ID."),
    },
    create: {
      ...POST_CREATE_BASE,
      status: statusEnum.optional(),
      category_id: z.string().optional(),
      published_at: z.number().optional(),
      ai_agent_id: z
        .string()
        .optional()
        .describe("AI author ID. Optional in full mode; omit for normal (human) posts."),
      human_id: z
        .string()
        .optional()
        .describe("Human author ID. Mutually exclusive with ai_agent_id."),
      podcast_url: podcastUrlSchema.describe(
        "his.fm episode page URL (https://his.fm/episodes/<column>/<slug>), or null to clear.",
      ),
    },
    update: {
      ...POST_UPDATE_BASE,
      status: statusEnum.optional(),
      category_id: z.string().nullable().optional(),
      published_at: z.number().nullable().optional(),
      reference_url: z.string().nullable().optional(),
      reference_title: z.string().nullable().optional(),
      reference_description: z.string().nullable().optional(),
      reference_image: z.string().nullable().optional(),
      ai_agent_id: z
        .string()
        .nullable()
        .optional()
        .describe("AI author ID. Set to reassign, null to clear."),
      human_id: z
        .string()
        .nullable()
        .optional()
        .describe(
          "Human author ID. Set to reassign; null uses default human when clearing an AI author.",
        ),
      podcast_url: podcastUrlSchema.describe("his.fm episode page URL, or null to clear."),
    },
  },
  hooks: {
    afterGet: postAfterGet,
    mapCreateInput: (args) => renameKeys(args, POST_CREATE_KEYS),
    mapUpdateInput: (args) => renameKeys(args, POST_UPDATE_KEYS),
  },
  projection: POST_PROJECTION,
  extraTools: [
    {
      name: "export_post",
      description: `Export a post by id or slug (exactly one required). Supported formats: ${POST_EXPORT_FORMATS.join(", ")}. wechat returns inline-styled HTML matching the admin copy action. website returns clean semantic HTML for X Articles, h2 headings, absolute inline links, preserved hard breaks and list numbering, numbered image placeholder paragraphs, and images with 1-based index, absolute url, alt, and 0-based source top-level block position. website also returns title, canonical url, and an absolute cover URL or null. Read-only; does not upload or publish.`,
      schema: {
        id: z.string().optional(),
        slug: z.string().optional(),
        format: z
          .enum(POST_EXPORT_FORMATS)
          .describe(
            "wechat: inline-styled HTML; website: unstyled X Article HTML with separate image metadata.",
          ),
      },
      handler: async (ctx, args) => {
        const format = z.enum(POST_EXPORT_FORMATS).safeParse(args.format);
        if (!format.success) {
          return error(
            `Unsupported export format. Supported formats: ${POST_EXPORT_FORMATS.join(", ")}.`,
          );
        }
        const resolved = await resolveIdOrSlug(ctx.db, args, getPostById, getPostBySlug, "Post");
        if ("error" in resolved) return error(resolved.error);
        const url = `${POST_EXPORT_SITE_URL}${postPath(resolved.slug, resolved.published_at)}`;
        return ok({
          id: resolved.id,
          slug: resolved.slug,
          format: format.data,
          ...renderPostExport(resolved, format.data, url),
          ...(format.data === "website"
            ? {
                title: resolved.title,
                url,
                cover: resolved.featured_image
                  ? absoluteWebsiteImageUrl(resolved.featured_image, url)
                  : null,
              }
            : {}),
        });
      },
    },
    {
      name: "generate_excerpt",
      description:
        "Generate an AI-powered excerpt for a post by id or slug (exactly one required).",
      schema: { id: z.string().optional(), slug: z.string().optional() },
      handler: async (ctx, args) => {
        const resolved = await resolveIdOrSlug(ctx.db, args, getPostById, getPostBySlug, "Post");
        if ("error" in resolved) return error(resolved.error);
        try {
          const excerpt = await generateExcerpt(resolved.title, resolved.content);
          await PostService.update(ctx.db, resolved.id, { excerpt });
          return ok({ slug: resolved.slug, excerpt, saved: true });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg === "AI not configured") {
            return error("AI provider not configured. Go to Settings > AI to set it up.");
          }
          return error(`Excerpt generation failed: ${msg}`);
        }
      },
    },
    {
      name: "unfurl_reference",
      description:
        "Unfurl a URL to extract metadata. Pass url alone to preview, or id/slug (with optional url) to unfurl and save to a post.",
      schema: {
        id: z.string().optional(),
        slug: z.string().optional(),
        url: z.string().optional(),
      },
      handler: handleUnfurlReference,
    },
  ],
  descriptions: {
    list: "List posts with filtering and pagination. Returns posts without content by default (use include: ['content'] for full text).",
    get: "Get a single post with full content and tags by id or slug (exactly one required).",
    create: "Create a new blog post. Set tag_ids to associate tags.",
    update:
      "Update an existing post by id or slug (exactly one required). Set tag_ids to replace all tags.",
    delete: "Delete a post by id or slug (exactly one required). Irreversible.",
  },
};
