// ---------------------------------------------------------------------------
// Post entity — aggregates (archives, years, adjacency, count refresh)
// ---------------------------------------------------------------------------

import type { Db } from "@/lib/db";
import type {
  AdjacentPost,
  AdjacentPosts,
  MonthlyArchive,
  PostYearCount,
  RelatedPost,
} from "./post-types";
import { archivesCache } from "./post-cache";

/**
 * Refresh post_count for a specific category by counting published posts.
 * Pass null/undefined for no-op.
 */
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

/** Refresh post_count for ALL categories from ground truth. */
export async function refreshAllCategoryPostCounts(db: Db): Promise<void> {
  await db.execute(
    `UPDATE categories SET post_count = (
      SELECT COUNT(*) FROM posts
      WHERE posts.category_id = categories.id AND posts.status = 'published'
    )`,
  );
}

/** Refresh post_count for ALL tags from ground truth. */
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
  const cached = useCache ? archivesCache.get() : null;
  if (cached) return cached;

  const sql = `
    SELECT
      CAST(strftime('%Y', published_at, 'unixepoch') AS INTEGER) AS year,
      CAST(strftime('%m', published_at, 'unixepoch') AS INTEGER) AS month,
      COUNT(*) AS count
    FROM posts
    WHERE status = 'published' AND published_at IS NOT NULL
    GROUP BY year, month
    ORDER BY year DESC, month DESC
  `;

  const { results } = await db.query<MonthlyArchive>(sql);
  if (useCache) archivesCache.set(results);
  return results;
}

export async function listPostYears(db: Db): Promise<PostYearCount[]> {
  const { results } = await db.query<PostYearCount>(
    `SELECT CAST(strftime('%Y', created_at, 'unixepoch') AS INTEGER) AS year,
            COUNT(*) AS count
       FROM posts
      GROUP BY year
      ORDER BY year DESC`,
  );
  return results;
}

export async function getAdjacentPosts(
  db: Db,
  publishedAt: number,
  postId: string,
): Promise<AdjacentPosts> {
  const prevSql = `
    SELECT slug, title, published_at
    FROM posts
    WHERE status = 'published'
      AND (published_at, id) < (?, ?)
    ORDER BY published_at DESC, id DESC
    LIMIT 1
  `;

  const nextSql = `
    SELECT slug, title, published_at
    FROM posts
    WHERE status = 'published'
      AND (published_at, id) > (?, ?)
    ORDER BY published_at ASC, id ASC
    LIMIT 1
  `;

  const [prev, next] = await Promise.all([
    db.firstOrNull<AdjacentPost>(prevSql, [publishedAt, postId]),
    db.firstOrNull<AdjacentPost>(nextSql, [publishedAt, postId]),
  ]);

  return { prev, next };
}

/**
 * Find related published posts ranked by shared tag count, then same category,
 * then publish recency. Excludes the current post and any adjacent slugs.
 */
export async function getRelatedPosts(
  db: Db,
  postId: string,
  categoryId: string | null,
  excludeSlugs: readonly string[] = [],
  limit = 4,
): Promise<RelatedPost[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(10, Math.max(1, Math.floor(limit))) : 4;
  const filteredExcludes = excludeSlugs.filter(Boolean);
  const excludeClause =
    filteredExcludes.length > 0
      ? `AND p.slug NOT IN (${filteredExcludes.map(() => "?").join(", ")})`
      : "";

  const sql = `
    SELECT p.id, p.slug, p.title, p.published_at
    FROM (
      SELECT pt2.post_id AS id, COUNT(*) AS shared_tags
      FROM post_tags pt1
      JOIN post_tags pt2 ON pt2.tag_id = pt1.tag_id AND pt2.post_id != ?
      WHERE pt1.post_id = ?
      GROUP BY pt2.post_id
      UNION ALL
      SELECT cp.id, 0 AS shared_tags
      FROM posts cp
      WHERE ? IS NOT NULL
        AND cp.category_id = ?
        AND cp.status = 'published'
        AND cp.published_at IS NOT NULL
        AND cp.id != ?
    ) cand
    CROSS JOIN posts p ON p.id = cand.id
    WHERE p.status = 'published'
      AND p.published_at IS NOT NULL
      AND p.id != ?
      ${excludeClause}
    GROUP BY p.id, p.slug, p.title, p.published_at, p.category_id
    ORDER BY
      MAX(cand.shared_tags) DESC,
      CASE WHEN ? IS NOT NULL AND p.category_id = ? THEN 1 ELSE 0 END DESC,
      p.published_at DESC
    LIMIT ?
  `;

  const params = [
    postId,
    postId,
    categoryId,
    categoryId,
    postId,
    postId,
    ...filteredExcludes,
    categoryId,
    categoryId,
    safeLimit,
  ];
  const { results } = await db.query<RelatedPost>(sql, params);
  return results;
}

/** Get SQLite rowid for a post (needed before FTS delete). */
export async function getPostRowid(db: Db, id: string): Promise<number | null> {
  const row = await db.firstOrNull<{ rowid: number }>("SELECT rowid FROM posts WHERE id = ?", [id]);
  return row?.rowid ?? null;
}
