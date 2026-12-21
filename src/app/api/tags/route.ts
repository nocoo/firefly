import { listTags, createTag } from "@/data/entities/tag";
import { createTaxonomyCollectionHandlers } from "@/app/api/_lib/taxonomy";

export const { GET, POST } = createTaxonomyCollectionHandlers({
  list: listTags,
  create: createTag,
});
