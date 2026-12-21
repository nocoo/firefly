import { readOptionalBodyString } from "@/lib/api/body-fields";

export function mapPostBodyFields(body: Record<string, unknown>) {
  return {
    excerpt: body.excerpt as string | null | undefined,
    categoryId: (body.categoryId ?? body.category_id) as string | null | undefined,
    aiAgentId: (body.aiAgentId ?? body.ai_agent_id) as string | null | undefined,
    humanId: readOptionalBodyString(body, "humanId", "human_id"),
    featuredImage: (body.featuredImage ?? body.featured_image) as string | null | undefined,
    commentEnabled: (body.commentEnabled ?? body.comment_enabled) as number | undefined,
    publishedAt: (body.publishedAt ?? body.published_at) as number | null | undefined,
    referenceUrl: (body.referenceUrl ?? body.reference_url) as string | null | undefined,
    referenceTitle: (body.referenceTitle ?? body.reference_title) as string | null | undefined,
    referenceDescription: (body.referenceDescription ?? body.reference_description) as
      string | null | undefined,
    referenceImage: (body.referenceImage ?? body.reference_image) as string | null | undefined,
    podcastUrl: readOptionalBodyString(body, "podcastUrl", "podcast_url"),
    tagIds: (body.tagIds ?? body.tag_ids) as string[] | undefined,
  };
}

export function mapCreatePostFields(body: Record<string, unknown>) {
  const fields = mapPostBodyFields(body);
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, k === "podcastUrl" ? v : (v ?? undefined)]),
  );
}
