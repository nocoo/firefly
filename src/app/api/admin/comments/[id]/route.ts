import { getDb } from "@/lib/db";
import { jsonResponse, notFoundResponse, withApi } from "@/lib/api";
import { deleteComment } from "@/data/entities/comment";
import { invalidatePostCaches } from "@/data/entities/post";

export const DELETE = withApi<{ id: string }>(
  async (_req, { params }) => {
    const deleted = await deleteComment(getDb(), (await params).id);
    if (!deleted) return notFoundResponse("Comment");
    invalidatePostCaches();
    return jsonResponse({ success: true });
  },
  { auth: "session" },
);
