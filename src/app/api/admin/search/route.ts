import { getDb } from "@/lib/db";
import { jsonResponse, withApi } from "@/lib/api";
import { searchPosts } from "@/data/entities/post";

export const GET = withApi(
  async (request) => {
    const query = new URL(request.url).searchParams.get("q")?.trim();
    if (!query) return jsonResponse({ posts: [], snippets: {}, total: 0, page: 1, pageSize: 10 });
    return jsonResponse(await searchPosts(getDb(), { query, status: null, pageSize: 10 }));
  },
  { auth: "session" },
);
