import { z } from "zod";
import {
  listCategories,
  getCategoryById,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
} from "@/data/entities/category";
import type { Category } from "@/models/types";
import { renameKeys, type EntityConfig } from "../framework";

export const categoryEntity: EntityConfig<Category> = {
  name: "category",
  display: "Category",
  plural: "categories",
  dataLayer: {
    list: (db) => listCategories(db),
    getById: getCategoryById,
    getBySlug: getCategoryBySlug,
    create: createCategory,
    update: updateCategory,
    delete: deleteCategory,
  },
  schemas: {
    create: {
      name: z.string(),
      slug: z.string(),
      description: z.string().optional(),
      sort_order: z.number().optional(),
    },
    update: {
      name: z.string().optional(),
      new_slug: z.string().optional(),
      description: z.string().nullable().optional(),
      sort_order: z.number().optional(),
    },
  },
  hooks: {
    mapCreateInput: (args) => renameKeys(args, { sort_order: "sortOrder" }),
    mapUpdateInput: (args) => renameKeys(args, { new_slug: "slug", sort_order: "sortOrder" }),
  },
  descriptions: {
    list: "List all categories ordered by sort_order then name.",
  },
};
