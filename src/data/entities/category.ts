import type { Db } from "@/lib/db";
import type { Category } from "@/models/types";
import { createTaxonomyEntity } from "@/data/core/taxonomy-factory";
import { nowEpoch } from "@/data/core/sql";

export interface CreateCategoryInput {
  name: string;
  slug: string;
  description?: string;
  sortOrder?: number;
}

export interface UpdateCategoryInput {
  name?: string;
  slug?: string;
  description?: string | null;
  sortOrder?: number;
}

export interface CategoryWithPostStats extends Category {
  total_posts: number;
  published_posts: number;
  draft_posts: number;
}

const entity = createTaxonomyEntity<Category, CreateCategoryInput, UpdateCategoryInput>({
  table: "categories",
  entityName: "Category",
  fields: { name: "name", slug: "slug", description: "description", sortOrder: "sort_order" },
  orderBy: "sort_order DESC, name ASC",
  cacheTtl: 5 * 60 * 1000,
  insertColumns: ["id", "name", "slug", "description", "sort_order", "created_at", "updated_at"],
  buildInsertParams: (id, input, now) => [
    id,
    input.name,
    input.slug,
    input.description ?? null,
    input.sortOrder ?? 1,
    now,
    now,
  ],
});

export const listCategories = entity.list;
export const getCategoryBySlug = entity.getBySlug;
export const getCategoryById = entity.getById;
export const createCategory = entity.create;
export const updateCategory = entity.update;
export const deleteCategory = entity.delete;
export const invalidateCategoryCache = entity.invalidateCache;

export async function reorderCategories(db: Db, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const now = nowEpoch();
  await db.batch(
    ids.map((id, index) => ({
      sql: "UPDATE categories SET sort_order = ?, updated_at = ? WHERE id = ?",
      params: [ids.length - index, now, id] as unknown[],
    })),
  );
  entity.invalidateCache();
}

export async function listCategoriesWithPostStats(db: Db): Promise<CategoryWithPostStats[]> {
  const { results } = await db.query<CategoryWithPostStats>(
    `SELECT c.*, COUNT(p.id) AS total_posts,
            SUM(CASE WHEN p.status = 'published' THEN 1 ELSE 0 END) AS published_posts,
            SUM(CASE WHEN p.status = 'draft' THEN 1 ELSE 0 END) AS draft_posts
     FROM categories c LEFT JOIN posts p ON p.category_id = c.id
     GROUP BY c.id ORDER BY c.sort_order DESC, c.name ASC`,
  );
  return results;
}
