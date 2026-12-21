import type { Db } from "@/lib/db";
import type { PostStatus, PostWithAgent } from "@/models/types";
import { createCache } from "@/lib/cache";
import { invalidatePublicContent } from "@/data/core/public-cache";
import { buildSetClauses, nowEpoch } from "@/data/core/sql";
import { excerptFromContent, readingTime } from "@/models/post";
import { renderMarkdown } from "@/models/markdown";
import {
  VIEW_QUERY,
  type AdjacentPost,
  type AdjacentPosts,
  type BatchUpdateInput,
  type CreatePostInput,
  type FtsSyncInput,
  type ListPostsOptions,
  type ListPostsResult,
  type MonthlyArchive,
  type PostYearCount,
  type RelatedPost,
  type SearchPostsOptions,
  type SearchResult,
  type UpdatePostInput,
} from "./post-types";

export type {
  AdjacentPost,
  AdjacentPosts,
  BatchUpdateInput,
  CreatePostInput,
  FtsSyncDelete,
  FtsSyncInput,
  FtsSyncUpsert,
  ListPostsOptions,
  ListPostsResult,
  MonthlyArchive,
  PostYearCount,
  RelatedPost,
  SearchPostsOptions,
  SearchResult,
  UpdatePostInput,
} from "./post-types";

const COUNT_TTL = 5 * 60 * 1000;
const COUNT_MAX_SIZE = 64;
const DEFAULT_PAGE_SIZE = 20;

const POST_FIELDS: Record<string, string> = {
  title: "title",
  slug: "slug",
  status: "status",
  categoryId: "category_id",
  featuredImage: "featured_image",
  commentEnabled: "comment_enabled",
  aiAgentId: "ai_agent_id",
  humanId: "human_id",
  podcastUrl: "podcast_url",
  referenceUrl: "reference_url",
  referenceTitle: "reference_title",
  referenceDescription: "reference_description",
  referenceImage: "reference_image",
};

const BATCH_FIELDS: Record<string, string> = {
  status: "status",
  categoryId: "category_id",
};

const countCache = new Map<string, { value: number; cachedAt: number }>();
const archivesCache = createCache<MonthlyArchive[]>(COUNT_TTL);

function countCacheGet(key: string): number | undefined {
  const entry = countCache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.cachedAt >= COUNT_TTL) {
    countCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function countCacheSet(key: string, value: number): void {
  countCache.delete(key);
  if (countCache.size >= COUNT_MAX_SIZE) {
    countCache.delete(countCache.keys().next().value as string);
  }
  countCache.set(key, { value, cachedAt: Date.now() });
}

export function invalidatePostCaches(): void {
  countCache.clear();
  archivesCache.invalidate();
  invalidatePublicContent();
}

function buildListFilters(options: ListPostsOptions): { where: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (options.status) {
    conditions.push("p.status = ?");
    params.push(options.status);
  }
  if (options.categoryId) {
    conditions.push("p.category_id = ?");
    params.push(options.categoryId);
  }
  if (options.aiAgentId !== undefined) {
    conditions.push("p.ai_agent_id = ?");
    params.push(options.aiAgentId);
  }
  if (options.tagId) {
    conditions.push("p.id IN (SELECT post_id FROM post_tags WHERE tag_id = ?)");
    params.push(options.tagId);
  }
  if (options.query) {
    conditions.push("(p.title LIKE ? OR p.slug LIKE ? OR p.content LIKE ? OR p.excerpt LIKE ?)");
    const like = `%${options.query}%`;
    params.push(like, like, like, like);
  }
  if (options.archiveYear != null) {
    conditions.push("CAST(strftime('%Y', p.published_at, 'unixepoch') AS INTEGER) = ?");
    params.push(options.archiveYear);
    if (options.archiveMonth != null) {
      conditions.push("CAST(strftime('%m', p.published_at, 'unixepoch') AS INTEGER) = ?");
      params.push(options.archiveMonth);
    }
  }

  return { where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "", params };
}

function buildOrderBy(
  sortBy: NonNullable<ListPostsOptions["sortBy"]>,
  sortOrder: NonNullable<ListPostsOptions["sortOrder"]>,
): string {
  const dir = sortOrder === "asc" ? "ASC" : "DESC";
  const orderMap: Record<string, string> = {
    published_at: `p.published_at ${dir}, p.created_at ${dir}`,
    created_at: `p.created_at ${dir}`,
    comment_count: `p.comment_count ${dir}, p.created_at DESC`,
    view_count: `p.view_count ${dir}, p.created_at DESC`,
    title: `p.title ${dir}`,
  };
  return `ORDER BY ${orderMap[sortBy] ?? orderMap.created_at}`;
}

export async function listPosts(
  db: Db,
  options: ListPostsOptions = {},
  cacheCount = true,
): Promise<ListPostsResult> {
  const {
    page = 1,
    pageSize = DEFAULT_PAGE_SIZE,
    sortBy = "published_at",
    sortOrder = "desc",
  } = options;
  const { where, params } = buildListFilters(options);
  const { results } = await db.query<PostWithAgent>(
    `${VIEW_QUERY} ${where} ${buildOrderBy(sortBy, sortOrder)} LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize],
  );

  const cacheKey = `${where}|${JSON.stringify(params)}`;
  let total = cacheCount ? countCacheGet(cacheKey) : undefined;
  if (total === undefined) {
    const countRow = await db.firstOrNull<{ count: number }>(
      `SELECT COUNT(*) AS count FROM posts p ${where}`,
      params,
    );
    total = countRow?.count ?? results.length;
    if (cacheCount) countCacheSet(cacheKey, total);
  }

  return { posts: results, total };
}

export async function getPostBySlug(
  db: Db,
  slug: string,
  status?: PostStatus,
): Promise<PostWithAgent | null> {
  const where = status ? "p.slug = ? AND p.status = ?" : "p.slug = ?";
  return db.firstOrNull<PostWithAgent>(
    `${VIEW_QUERY} WHERE ${where}`,
    status ? [slug, status] : [slug],
  );
}

export async function getPostById(db: Db, id: string): Promise<PostWithAgent | null> {
  return db.firstOrNull<PostWithAgent>(`${VIEW_QUERY} WHERE p.id = ?`, [id]);
}

export async function createPost(db: Db, input: CreatePostInput): Promise<PostWithAgent> {
  const id = crypto.randomUUID();
  const now = nowEpoch();

  await db.execute(
    `INSERT INTO posts (
      id, title, slug, content, content_html, excerpt, status,
      category_id, ai_agent_id, human_id, featured_image, comment_enabled,
      reading_time, published_at,
      reference_url, reference_title, reference_description, reference_image,
      podcast_url, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.title,
      input.slug,
      input.content,
      renderMarkdown(input.content),
      input.excerpt ?? excerptFromContent(input.content),
      input.status,
      input.categoryId ?? null,
      input.aiAgentId ?? null,
      input.humanId ?? null,
      input.featuredImage ?? null,
      input.commentEnabled ?? 0,
      readingTime(input.content),
      input.publishedAt ?? (input.status === "published" ? now : null),
      input.referenceUrl ?? null,
      input.referenceTitle ?? null,
      input.referenceDescription ?? null,
      input.referenceImage ?? null,
      input.podcastUrl ?? null,
      now,
      now,
    ],
  );

  invalidatePostCaches();
  const post = await getPostById(db, id);
  if (!post) throw new Error(`Failed to retrieve Post ${id} after creation`);
  return post;
}

export async function updatePost(
  db: Db,
  id: string,
  input: UpdatePostInput,
): Promise<PostWithAgent | null> {
  const existing = await getPostById(db, id);
  if (!existing) return null;

  const { setClauses, params } = buildSetClauses(input, POST_FIELDS);

  if (input.content !== undefined) {
    setClauses.push("content = ?", "reading_time = ?", "content_html = ?");
    params.push(input.content, readingTime(input.content), renderMarkdown(input.content));
  }
  if (input.excerpt !== undefined) {
    setClauses.push("excerpt = ?");
    params.push(input.excerpt ?? excerptFromContent(input.content ?? existing.content));
  } else if (input.content !== undefined) {
    setClauses.push("excerpt = ?");
    params.push(excerptFromContent(input.content));
  }
  // Clear orphan reference metadata when referenceUrl is cleared.
  if (input.referenceUrl === null) {
    for (const [key, col] of [
      ["referenceTitle", "reference_title"],
      ["referenceDescription", "reference_description"],
      ["referenceImage", "reference_image"],
    ] as const) {
      if (input[key] === undefined) {
        setClauses.push(`${col} = ?`);
        params.push(null);
      }
    }
  }
  const finalPublishedAt =
    input.publishedAt !== undefined ? input.publishedAt : existing.published_at;
  if ((input.status ?? existing.status) === "published" && finalPublishedAt == null) {
    setClauses.push("published_at = ?");
    params.push(nowEpoch());
  } else if (input.publishedAt !== undefined) {
    setClauses.push("published_at = ?");
    params.push(input.publishedAt);
  }

  if (setClauses.length === 0) return existing;

  setClauses.push("updated_at = ?");
  params.push(nowEpoch(), id);
  await db.execute(`UPDATE posts SET ${setClauses.join(", ")} WHERE id = ?`, params);
  invalidatePostCaches();
  return getPostById(db, id);
}

export async function deletePost(db: Db, id: string): Promise<boolean> {
  const meta = await db.execute("DELETE FROM posts WHERE id = ?", [id]);
  if (meta.changes > 0) invalidatePostCaches();
  return meta.changes > 0;
}

export async function batchUpdatePosts(
  db: Db,
  ids: string[],
  input: BatchUpdateInput,
): Promise<number> {
  if (ids.length === 0) return 0;
  const { setClauses, params } = buildSetClauses(input, BATCH_FIELDS);
  if (setClauses.length === 0) return 0;

  const now = nowEpoch();
  setClauses.push("updated_at = ?");
  params.push(now);
  if (input.status === "published") {
    setClauses.push("published_at = COALESCE(published_at, ?)");
    params.push(now);
  }

  const placeholders = ids.map(() => "?").join(", ");
  const result = await db.execute(
    `UPDATE posts SET ${setClauses.join(", ")} WHERE id IN (${placeholders})`,
    [...params, ...ids],
  );
  if (result.changes > 0) invalidatePostCaches();
  return result.changes;
}

type TagRow = { id: string; name: string; slug: string };

export async function getPostTags(db: Db, postId: string): Promise<TagRow[]> {
  const { results } = await db.query<TagRow>(
    `SELECT t.id, t.name, t.slug FROM tags t
     INNER JOIN post_tags pt ON pt.tag_id = t.id
     WHERE pt.post_id = ? ORDER BY t.name`,
    [postId],
  );
  return results;
}

export async function getPostsTagsMap(db: Db, postIds: string[]): Promise<Map<string, TagRow[]>> {
  if (postIds.length === 0) return new Map();
  const placeholders = postIds.map(() => "?").join(", ");
  const { results } = await db.query<{ post_id: string } & TagRow>(
    `SELECT pt.post_id, t.id, t.name, t.slug FROM tags t
     INNER JOIN post_tags pt ON pt.tag_id = t.id
     WHERE pt.post_id IN (${placeholders}) ORDER BY t.name`,
    postIds,
  );
  const map = new Map<string, TagRow[]>();
  for (const row of results) {
    const list = map.get(row.post_id) ?? [];
    list.push({ id: row.id, name: row.name, slug: row.slug });
    map.set(row.post_id, list);
  }
  return map;
}

export async function setPostTags(db: Db, postId: string, tagIds: string[]): Promise<void> {
  if (tagIds.length === 0) {
    await db.execute("DELETE FROM post_tags WHERE post_id = ?", [postId]);
    return;
  }
  await db.batch([
    { sql: "DELETE FROM post_tags WHERE post_id = ?", params: [postId] },
    ...tagIds.map((tagId) => ({
      sql: "INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)",
      params: [postId, tagId] as unknown[],
    })),
  ]);
}

export async function refreshCategoryPostCount(
  db: Db,
  categoryId: string | null | undefined,
): Promise<void> {
  if (!categoryId) return;
  await db.execute(
    `UPDATE categories SET post_count = (
      SELECT COUNT(*) FROM posts WHERE category_id = ? AND status = 'published'
    ) WHERE id = ?`,
    [categoryId, categoryId],
  );
}

export async function refreshAllCategoryPostCounts(db: Db): Promise<void> {
  await db.execute(
    `UPDATE categories SET post_count = (
      SELECT COUNT(*) FROM posts
      WHERE posts.category_id = categories.id AND posts.status = 'published'
    )`,
  );
}

export async function refreshAllTagPostCounts(db: Db): Promise<void> {
  await db.execute(
    `UPDATE tags SET post_count = (
      SELECT COUNT(*) FROM post_tags pt
      INNER JOIN posts p ON p.id = pt.post_id AND p.status = 'published'
      WHERE pt.tag_id = tags.id
    )`,
  );
}

export async function listMonthlyArchives(db: Db, useCache = true): Promise<MonthlyArchive[]> {
  if (useCache) {
    const cached = archivesCache.get();
    if (cached) return cached;
  }
  const { results } = await db.query<MonthlyArchive>(
    `SELECT CAST(strftime('%Y', published_at, 'unixepoch') AS INTEGER) AS year,
            CAST(strftime('%m', published_at, 'unixepoch') AS INTEGER) AS month,
            COUNT(*) AS count
     FROM posts WHERE status = 'published' AND published_at IS NOT NULL
     GROUP BY year, month ORDER BY year DESC, month DESC`,
  );
  if (useCache) archivesCache.set(results);
  return results;
}

export async function listPostYears(db: Db): Promise<PostYearCount[]> {
  const { results } = await db.query<PostYearCount>(
    `SELECT CAST(strftime('%Y', created_at, 'unixepoch') AS INTEGER) AS year, COUNT(*) AS count
     FROM posts GROUP BY year ORDER BY year DESC`,
  );
  return results;
}

export async function getAdjacentPosts(
  db: Db,
  publishedAt: number,
  postId: string,
): Promise<AdjacentPosts> {
  const params = [publishedAt, postId];
  const [prev, next] = await Promise.all([
    db.firstOrNull<AdjacentPost>(
      `SELECT slug, title, published_at FROM posts
       WHERE status = 'published' AND (published_at, id) < (?, ?)
       ORDER BY published_at DESC, id DESC LIMIT 1`,
      params,
    ),
    db.firstOrNull<AdjacentPost>(
      `SELECT slug, title, published_at FROM posts
       WHERE status = 'published' AND (published_at, id) > (?, ?)
       ORDER BY published_at ASC, id ASC LIMIT 1`,
      params,
    ),
  ]);
  return { prev, next };
}

export async function getRelatedPosts(
  db: Db,
  postId: string,
  categoryId: string | null,
  excludeSlugs: readonly string[] = [],
  limit = 4,
): Promise<RelatedPost[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(10, Math.max(1, Math.floor(limit))) : 4;
  const excludes = excludeSlugs.filter(Boolean);
  const excludeClause =
    excludes.length > 0 ? `AND p.slug NOT IN (${excludes.map(() => "?").join(", ")})` : "";
  const { results } = await db.query<RelatedPost>(
    `SELECT p.id, p.slug, p.title, p.published_at
     FROM (
       SELECT pt2.post_id AS id, COUNT(*) AS shared_tags
       FROM post_tags pt1
       JOIN post_tags pt2 ON pt2.tag_id = pt1.tag_id AND pt2.post_id != ?
       WHERE pt1.post_id = ?
       GROUP BY pt2.post_id
       UNION ALL
       SELECT cp.id, 0 AS shared_tags
       FROM posts cp
       WHERE ? IS NOT NULL AND cp.category_id = ? AND cp.status = 'published'
         AND cp.published_at IS NOT NULL AND cp.id != ?
     ) cand
     CROSS JOIN posts p ON p.id = cand.id
     WHERE p.status = 'published' AND p.published_at IS NOT NULL AND p.id != ? ${excludeClause}
     GROUP BY p.id, p.slug, p.title, p.published_at, p.category_id
     ORDER BY MAX(cand.shared_tags) DESC,
       CASE WHEN ? IS NOT NULL AND p.category_id = ? THEN 1 ELSE 0 END DESC,
       p.published_at DESC
     LIMIT ?`,
    [
      postId,
      postId,
      categoryId,
      categoryId,
      postId,
      postId,
      ...excludes,
      categoryId,
      categoryId,
      safeLimit,
    ],
  );
  return results;
}

export async function getPostRowid(db: Db, id: string): Promise<number | null> {
  const row = await db.firstOrNull<{ rowid: number }>("SELECT rowid FROM posts WHERE id = ?", [id]);
  return row?.rowid ?? null;
}

function sanitizePage(value: number | undefined, fallback: number, max?: number): number {
  const n = value ?? fallback;
  if (!Number.isFinite(n) || n < 1) return fallback;
  const clamped = Math.floor(n);
  return max ? Math.min(clamped, max) : clamped;
}

export async function searchPosts(db: Db, options: SearchPostsOptions): Promise<SearchResult> {
  const status = options.status === null ? null : (options.status ?? "published");
  const body: Record<string, unknown> = {
    query: options.query,
    page: sanitizePage(options.page, 1),
    pageSize: sanitizePage(options.pageSize, DEFAULT_PAGE_SIZE, 100),
  };
  if (status) body.status = status;
  return db.call<SearchResult>("/api/v1/fts-search", body, { retry: "idempotent" });
}

export async function ftsSync(db: Db, input: FtsSyncInput): Promise<void> {
  await db.call("/api/v1/fts-sync", input);
}
