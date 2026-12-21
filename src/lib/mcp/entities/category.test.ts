import { describe, it, expect, vi } from "bun:test";
import { createMockDb } from "@/data/core/test-utils";

vi.hoisted(() => {
  vi.resetModules();
});

import {
  getCategoryById,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
} from "@/data/entities/category";
import { categoryEntity } from "./category";

describe("categoryEntity", () => {
  it("defines categories plural and wires dataLayer", async () => {
    expect(categoryEntity.name).toBe("category");
    expect(categoryEntity.display).toBe("Category");
    expect(categoryEntity.plural).toBe("categories");
    expect(categoryEntity.dataLayer.getById).toBe(getCategoryById);
    expect(categoryEntity.dataLayer.getBySlug).toBe(getCategoryBySlug);
    expect(categoryEntity.dataLayer.create).toBe(createCategory);
    expect(categoryEntity.dataLayer.update).toBe(updateCategory);
    expect(categoryEntity.dataLayer.delete).toBe(deleteCategory);

    const db = createMockDb();
    vi.mocked(db.query).mockResolvedValue({ results: [], meta: { changes: 0, duration: 0 } });
    await categoryEntity.dataLayer.list(db);
  });

  it("maps sort_order on create and new_slug/sort_order on update", () => {
    expect(
      categoryEntity.hooks?.mapCreateInput?.({ name: "Tech", slug: "tech", sort_order: 2 }),
    ).toEqual({ name: "Tech", slug: "tech", sortOrder: 2 });

    expect(
      categoryEntity.hooks?.mapUpdateInput?.({
        new_slug: "technology",
        sort_order: 10,
        description: null,
      }),
    ).toEqual({ slug: "technology", sortOrder: 10, description: null });
  });
});
