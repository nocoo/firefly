import { getDb } from "@/lib/db";
import { jsonResponse, notFoundResponse, withApi } from "@/lib/api";
import { getPostBySlug } from "@/data/entities/post";
import { getPostBySlug as getPublicPostBySlug } from "@/data/public-content";
import type { PostStatus } from "@/models/types";
import { PostService } from "@/services/post-service";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";
import { mapPostBodyFields } from "@/app/api/_lib/post-body";

type Params = { slug: string };

export const GET = withApi<Params>(async (_req, { params }) => {
  const post = await getPublicPostBySlug(getDb(), (await params).slug);
  if (!post) return notFoundResponse("Post");
  const response = jsonResponse(post);
  response.headers.set("Cache-Control", PUBLIC_CONTENT_CACHE_CONTROL);
  return response;
});

export const PUT = withApi<Params>(
  async (request, { params }) => {
    const db = getDb();
    const existing = await getPostBySlug(db, (await params).slug);
    if (!existing) return notFoundResponse("Post");

    const body = (await request.json()) as Record<string, unknown>;
    const updated = await PostService.update(db, existing.id, {
      title: body.title as string | undefined,
      slug: body.slug as string | undefined,
      content: body.content as string | undefined,
      status: body.status as PostStatus | undefined,
      ...mapPostBodyFields(body),
    });
    return updated ? jsonResponse(updated) : notFoundResponse("Post");
  },
  { auth: "session" },
);

export const DELETE = withApi<Params>(
  async (_req, { params }) => {
    const db = getDb();
    const existing = await getPostBySlug(db, (await params).slug);
    if (!existing) return notFoundResponse("Post");
    const deleted = await PostService.delete(db, existing.id);
    return deleted ? jsonResponse({ deleted: true }) : notFoundResponse("Post");
  },
  { auth: "session" },
);
