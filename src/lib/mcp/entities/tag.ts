import { z } from "zod";
import {
  listTags,
  getTagById,
  getTagBySlug,
  createTag,
  updateTag,
  deleteTag,
} from "@/data/entities/tag";
import type { Tag } from "@/models/types";
import { renameKeys, type EntityConfig } from "../framework";

export const tagEntity: EntityConfig<Tag> = {
  name: "tag",
  display: "Tag",
  dataLayer: {
    list: (db) => listTags(db),
    getById: getTagById,
    getBySlug: getTagBySlug,
    create: createTag,
    update: updateTag,
    delete: deleteTag,
  },
  schemas: {
    create: {
      name: z.string(),
      slug: z.string(),
    },
    update: {
      name: z.string().optional(),
      new_slug: z.string().optional(),
    },
  },
  hooks: {
    mapUpdateInput: (args) => renameKeys(args, { new_slug: "slug" }),
  },
  descriptions: {
    list: "List all tags ordered by name.",
  },
};
