import type { Db } from "@/lib/db";
import type { ListPostsOptions } from "@/data/entities/post";
import { listCategories } from "@/data/entities/category";
import { listTags } from "@/data/entities/tag";
import { listHumans, getDefaultHumanIdUncached } from "@/data/entities/human";
import { listAiAgents } from "@/data/entities/ai-agent";
import type { PostStatus } from "@/models/types";

const VALID_SORT_BY = [
  "published_at",
  "created_at",
  "comment_count",
  "view_count",
  "title",
] as const;
export type AdminPostSortBy = (typeof VALID_SORT_BY)[number];

export function parseAdminPostListParams(
  raw: URLSearchParams | Record<string, string | undefined>,
  defaultPageSize?: number,
) {
  const get = (k: string) => (raw instanceof URLSearchParams ? raw.get(k) : raw[k]) || undefined;
  const sortByParam = get("sort_by");
  const sortBy: AdminPostSortBy = VALID_SORT_BY.includes(sortByParam as AdminPostSortBy)
    ? (sortByParam as AdminPostSortBy)
    : "created_at";
  const sortOrderParam = get("sort_order");
  const sortOrder: "asc" | "desc" = sortOrderParam === "asc" ? "asc" : "desc";
  const page = get("page") ? Math.max(1, parseInt(get("page") ?? "", 10) || 1) : undefined;
  const pageSize = get("pageSize")
    ? parseInt(get("pageSize") ?? "", 10) || undefined
    : defaultPageSize;
  const archiveYear = parseInt(get("year") ?? "", 10) || undefined;
  const archiveMonth = parseInt(get("month") ?? "", 10) || undefined;

  const status = get("status") as PostStatus | undefined;
  const categoryId = get("category");
  const tagId = get("tag");

  const options: ListPostsOptions = {
    ...(status && { status }),
    ...(categoryId && { categoryId }),
    ...(tagId && { tagId }),
    ...(archiveYear && { archiveYear }),
    ...(archiveMonth && { archiveMonth }),
    ...(page && { page }),
    ...(pageSize && { pageSize }),
    sortBy,
    ...((sortOrderParam === "asc" || sortOrderParam === "desc") && { sortOrder }),
  };

  return { options, page: page ?? 1, sortBy, sortOrder };
}

export async function loadPostFormData(db: Db) {
  const [categories, tags, humans, agents, defaultHumanId] = await Promise.all([
    listCategories(db),
    listTags(db),
    listHumans(db),
    listAiAgents(db),
    getDefaultHumanIdUncached(db),
  ]);
  return { categories, tags, humans, agents, defaultHumanId };
}
