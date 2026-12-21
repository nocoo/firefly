import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { searchPosts } from "@/data/entities/post";

function safePositiveInt(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 1 ? n : undefined;
}

export const GET = withApi(async (request) => {
  const sp = new URL(request.url).searchParams;
  const query = sp.get("q")?.trim();
  if (!query) return errorResponse("q query parameter is required");

  return jsonResponse(
    await searchPosts(getDb(), {
      query,
      status: "published",
      page: safePositiveInt(sp.get("page")),
      pageSize: safePositiveInt(sp.get("page_size")),
    }),
  );
});
