import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { listPosts, listPostYears, getPostsTagsMap } from "@/data/entities/post";
import { listCategories } from "@/data/entities/category";
import { listTags } from "@/data/entities/tag";
import { AdminPostsClient } from "@/components/admin/admin-posts-client";
import { parseAdminPostListParams } from "../_shared";

export const metadata: Metadata = { title: "文章" };
const PAGE_SIZE = 30;

export default async function AdminPostsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const db = getDb();
  const { options, page, sortBy, sortOrder } = parseAdminPostListParams(params, PAGE_SIZE);

  const [result, categories, tags, yearCounts] = await Promise.all([
    listPosts(db, { ...options, page, sortOrder }),
    listCategories(db),
    listTags(db),
    listPostYears(db),
  ]);

  const postsTagsMap = await getPostsTagsMap(
    db,
    result.posts.map((p) => p.id),
  );

  return (
    <AdminPostsClient
      posts={result.posts.map((post) => ({ ...post, tags: postsTagsMap.get(post.id) ?? [] }))}
      total={result.total}
      categories={categories}
      tags={tags}
      yearCounts={yearCounts}
      currentParams={{
        status: params.status,
        category: params.category,
        tag: params.tag,
        year: params.year,
        month: params.month,
        sort_by: params.sort_by,
        sort_order: params.sort_order,
      }}
      currentPage={page}
      pageSize={PAGE_SIZE}
      currentSortBy={sortBy}
      currentSortOrder={sortOrder}
    />
  );
}
