import { listCategories, createCategory, type CreateCategoryInput } from "@/data/entities/category";
import { createTaxonomyCollectionHandlers } from "@/app/api/_lib/taxonomy";

export const { GET, POST } = createTaxonomyCollectionHandlers({
  list: listCategories,
  create: createCategory,
  parseExtra: (body): Partial<CreateCategoryInput> => {
    const sortOrder = body.sortOrder ?? body.sort_order;
    return {
      ...(body.description != null && { description: body.description as string }),
      ...(sortOrder != null && { sortOrder: sortOrder as number }),
    };
  },
});
