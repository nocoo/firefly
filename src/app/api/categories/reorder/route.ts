import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { reorderCategories } from "@/data/entities/category";

export const PUT = withApi(async (request) => {
  const { ids } = (await request.json()) as { ids?: string[] };
  if (!Array.isArray(ids) || ids.length === 0)
    return errorResponse("ids must be a non-empty array");
  await reorderCategories(getDb(), ids);
  return jsonResponse({ ok: true });
});
