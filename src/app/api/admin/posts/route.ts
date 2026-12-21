import { getDb } from "@/lib/db";
import { jsonResponse, withApi } from "@/lib/api";
import { listPosts } from "@/data/entities/post";
import { parseAdminPostListParams } from "@/app/admin/posts/_shared";

export const GET = withApi(
  async (request) => {
    const { options } = parseAdminPostListParams(new URL(request.url).searchParams);
    return jsonResponse(await listPosts(getDb(), options));
  },
  { auth: "session" },
);
