import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { listPosts } from "@/data/public-content";
import type { ListPostsOptions } from "@/data/entities/post";
import type { PostStatus } from "@/models/types";
import { PostService } from "@/services/post-service";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";
import { mapCreatePostFields } from "@/app/api/_lib/post-body";

export const GET = withApi(async (request) => {
  const sp = new URL(request.url).searchParams;
  // Public GET always returns published posts only (ignore any status query param).
  const options: ListPostsOptions = { status: "published" };
  const categoryId = sp.get("category_id");
  const tagId = sp.get("tag_id");
  const query = sp.get("q");
  const page = sp.get("page");
  const pageSize = sp.get("page_size");
  if (categoryId) options.categoryId = categoryId;
  if (tagId) options.tagId = tagId;
  if (query) options.query = query;
  if (page) options.page = parseInt(page, 10);
  if (pageSize) options.pageSize = parseInt(pageSize, 10);

  const response = jsonResponse(await listPosts(getDb(), options));
  response.headers.set("Cache-Control", PUBLIC_CONTENT_CACHE_CONTROL);
  return response;
});

export const POST = withApi(async (request) => {
  const body = (await request.json()) as Record<string, unknown>;
  const title = body.title as string | undefined;
  const slug = body.slug as string | undefined;
  if (!title?.trim()) return errorResponse("title is required");
  if (!slug?.trim()) return errorResponse("slug is required");
  if (!body.content && body.content !== "") return errorResponse("content is required");

  const post = await PostService.create(getDb(), {
    ...mapCreatePostFields(body),
    title: title.trim(),
    slug: slug.trim(),
    content: body.content as string,
    status: (body.status as PostStatus) || "draft",
  });
  return jsonResponse(post, 201);
});
