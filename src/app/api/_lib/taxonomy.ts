import { type Db, getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";

export function createTaxonomyCollectionHandlers<
  T,
  Input extends { name: string; slug: string },
>(config: {
  list: (db: Db) => Promise<T[]>;
  create: (db: Db, input: Input) => Promise<T>;
  parseExtra?: (body: Record<string, unknown>) => Partial<Input>;
}) {
  return {
    GET: withApi(async () => jsonResponse(await config.list(getDb()))),
    POST: withApi(async (request) => {
      const body = (await request.json()) as Record<string, unknown>;
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const slug = typeof body.slug === "string" ? body.slug.trim() : "";
      if (!name) return errorResponse("name is required");
      if (!slug) return errorResponse("slug is required");

      const created = await config.create(getDb(), {
        name,
        slug,
        ...config.parseExtra?.(body),
      } as Input);
      return jsonResponse(created, 201);
    }),
  };
}
