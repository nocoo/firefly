import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { PostService } from "@/services/post-service";
import type { PostStatus } from "@/models/types";

const VALID_STATUSES = new Set<PostStatus>(["draft", "published", "private", "archived"]);

export const PATCH = withApi(
  async (request) => {
    const body = (await request.json()) as { ids?: unknown; updates?: Record<string, unknown> };
    if (!Array.isArray(body.ids) || body.ids.length === 0) {
      return errorResponse("ids must be a non-empty array", 400);
    }
    const updates = body.updates;
    if (!updates || typeof updates !== "object") {
      return errorResponse("updates must be an object", 400);
    }
    if (updates.status !== undefined && !VALID_STATUSES.has(updates.status as PostStatus)) {
      return errorResponse(`Invalid status: ${updates.status}`, 400);
    }

    const sanitized: { status?: PostStatus; categoryId?: string | null } = {};
    if (updates.status !== undefined) sanitized.status = updates.status as PostStatus;
    const catId = updates.categoryId ?? updates.category_id;
    if (catId !== undefined) sanitized.categoryId = catId as string | null;
    if (Object.keys(sanitized).length === 0) {
      return errorResponse("updates must contain at least one of: status, category_id", 400);
    }

    return jsonResponse({
      changed: await PostService.batchUpdate(getDb(), body.ids as string[], sanitized),
    });
  },
  { auth: "session" },
);
