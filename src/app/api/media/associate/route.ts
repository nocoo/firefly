import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { associateMedia } from "@/data/entities/media";

export const PATCH = withApi(
  async (request) => {
    const { mediaIds, postId } = (await request.json()) as { mediaIds: unknown; postId: unknown };
    if (
      !Array.isArray(mediaIds) ||
      mediaIds.length === 0 ||
      !mediaIds.every((id): id is string => typeof id === "string")
    ) {
      return errorResponse("mediaIds must be a non-empty array of strings", 400);
    }
    if (typeof postId !== "string" || postId.length === 0) {
      return errorResponse("postId must be a non-empty string", 400);
    }

    const db = getDb();
    const post = await db.firstOrNull<{ id: string }>("SELECT id FROM posts WHERE id = ?", [
      postId,
    ]);
    if (!post) return errorResponse("Post not found", 400);
    return jsonResponse({ updated: await associateMedia(db, mediaIds, postId) });
  },
  { logLabel: "Associate media error", fallbackMessage: "Failed to associate media" },
);
