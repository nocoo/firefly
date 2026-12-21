import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { Category } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import {
  createCategory,
  deleteCategory,
  getCategoryById,
  getCategoryBySlug,
  invalidateCategoryCache,
  listCategories,
  listCategoriesWithPostStats,
  reorderCategories,
  updateCategory,
} from "./category";

const sample: Category = {
  id: "cat-1",
  name: "Tech",
  slug: "tech",
  description: "Tech articles",
  sort_order: 10,
  post_count: 5,
  created_at: 100,
  updated_at: 100,
};

describe("category entity", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
    invalidateCategoryCache();
  });

  it("wires taxonomy CRUD for categories table, ordering, defaults, and column mappings", async () => {
    vi.mocked(db.query).mockResolvedValue({ results: [sample], meta: { changes: 0, duration: 1 } });
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sample);

    expect(await listCategories(db)).toEqual([sample]);
    expect(vi.mocked(db.query).mock.calls[0][0]).toContain("ORDER BY sort_order DESC, name ASC");
    await listCategories(db, false);
    expect(db.query).toHaveBeenCalledTimes(2);

    await getCategoryBySlug(db, "tech");
    await getCategoryById(db, "cat-1");
    await createCategory(db, { name: "Tech", slug: "tech" });
    expect(vi.mocked(db.execute).mock.calls[0][1]?.slice(3, 5)).toEqual([null, 1]);

    await updateCategory(db, "cat-1", { sortOrder: 5, description: null });
    expect(vi.mocked(db.execute).mock.calls[1][0]).toContain("sort_order = ?");
    expect(await deleteCategory(db, "cat-1")).toBe(true);
  });

  it("reorders categories in descending sort_order and skips empty input", async () => {
    await reorderCategories(db, []);
    expect(db.batch).not.toHaveBeenCalled();

    vi.mocked(db.batch).mockResolvedValue([]);
    await reorderCategories(db, ["a", "b", "c"]);
    const stmts = vi.mocked(db.batch).mock.calls[0][0];
    expect(stmts).toHaveLength(3);
    expect(stmts[0].params?.[0]).toBe(3);
    expect(stmts[0].params?.[2]).toBe("a");
    expect(stmts[2].params?.[0]).toBe(1);
  });

  it("lists categories enriched with post stats", async () => {
    const enriched = { ...sample, total_posts: 10, published_posts: 8, draft_posts: 2 };
    vi.mocked(db.query).mockResolvedValue({
      results: [enriched],
      meta: { changes: 0, duration: 1 },
    });
    const res = await listCategoriesWithPostStats(db);
    expect(vi.mocked(db.query).mock.calls[0][0]).toContain("LEFT JOIN posts");
    expect(res).toEqual([enriched]);
  });
});
