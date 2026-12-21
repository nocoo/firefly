import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, notFoundResponse, withApi } from "@/lib/api";
import { getPostBySlug } from "@/data/entities/post";
import { generateExcerpt } from "@/services/ai";

export const POST = withApi<{ slug: string }>(
  async (_req, { params }) => {
    const post = await getPostBySlug(getDb(), (await params).slug);
    if (!post) return notFoundResponse("Post");
    return jsonResponse({ excerpt: await generateExcerpt(post.title, post.content) });
  },
  {
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Unknown error";
      return msg === "AI not configured"
        ? errorResponse("AI provider not configured. Go to Settings > AI to set it up.", 400)
        : errorResponse(`Excerpt generation failed: ${msg}`, 502);
    },
  },
);
