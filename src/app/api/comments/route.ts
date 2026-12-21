import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi, parseJsonBody } from "@/lib/api";
import { createComment } from "@/data/entities/comment";
import { getPostById, invalidatePostCaches } from "@/data/entities/post";
import { getSiteSettings } from "@/data/settings";

export const POST = withApi(
  async (request, { session }) => {
    const parsed = await parseJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const postId = body.post_id;
    const content = body.content;
    if (typeof postId !== "string" || !postId) return errorResponse("post_id is required");
    if (typeof content !== "string" || !content.trim()) return errorResponse("content is required");
    if (content.length > 4000) return errorResponse("content exceeds 4000 characters");

    const parentId = typeof body.parent_id === "string" && body.parent_id ? body.parent_id : null;
    const authorName =
      typeof body.author_name === "string" && body.author_name.trim()
        ? body.author_name.trim()
        : (session?.user?.name ?? "Admin");

    const db = getDb();
    const [post, settings] = await Promise.all([getPostById(db, postId), getSiteSettings(db)]);
    if (!post) return errorResponse("Post not found", 404);
    if (post.status !== "published") {
      return errorResponse("Comments are not allowed on this post", 403);
    }
    if (!settings.commentsEnabled || !post.comment_enabled) {
      return errorResponse("Comments are disabled for this post", 403);
    }

    if (parentId) {
      const parent = await db.firstOrNull<{ post_id: string }>(
        "SELECT post_id FROM comments WHERE id = ?",
        [parentId],
      );
      if (!parent || parent.post_id !== postId) return errorResponse("Invalid parent comment", 400);
    }

    const comment = await createComment(db, {
      postId,
      authorName,
      content: content.trim(),
      parentId,
      authorEmail: session?.user?.email ?? null,
    });
    invalidatePostCaches();
    return jsonResponse(comment, 201);
  },
  { auth: "session" },
);
