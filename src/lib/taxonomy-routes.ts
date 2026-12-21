import type { NextRequest } from "next/server";
import { errorResponse, jsonResponse, notFoundResponse } from "@/lib/api";
import { type Db, DbError, getDb } from "@/lib/db";

export interface TaxonomySlugRouteConfig<T extends { id: string }, UpdateInput> {
  entityName: string;
  getBySlug: (db: Db, slug: string) => Promise<T | null>;
  update: (db: Db, id: string, input: UpdateInput) => Promise<T | null>;
  delete: (db: Db, id: string) => Promise<boolean>;
  parseUpdateBody?: (body: Record<string, unknown>) => UpdateInput;
}

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export function createTaxonomySlugHandlers<T extends { id: string }, UpdateInput>(
  config: TaxonomySlugRouteConfig<T, UpdateInput>,
) {
  const { entityName, getBySlug, update, delete: del, parseUpdateBody } = config;

  async function withEntity(
    params: RouteParams["params"],
    run: (db: Db, entity: T) => Promise<ReturnType<typeof jsonResponse>>,
  ) {
    try {
      const { slug } = await params;
      const db = getDb();
      const existing = await getBySlug(db, slug);
      if (!existing) return notFoundResponse(entityName);
      return await run(db, existing);
    } catch (error) {
      if (error instanceof DbError) return errorResponse(error.message, error.status ?? 500);
      console.error(`${entityName} API error:`, error);
      return errorResponse("Internal server error", 500);
    }
  }

  return {
    GET(_request: NextRequest, { params }: RouteParams) {
      return withEntity(params, async (_db, entity) => jsonResponse(entity));
    },
    PUT(request: NextRequest, { params }: RouteParams) {
      return withEntity(params, async (db, existing) => {
        let raw: Record<string, unknown>;
        try {
          raw = await request.json();
        } catch {
          return errorResponse("Invalid JSON body");
        }
        const input = parseUpdateBody ? parseUpdateBody(raw) : (raw as UpdateInput);
        const updated = await update(db, existing.id, input);
        return updated ? jsonResponse(updated) : notFoundResponse(entityName);
      });
    },
    DELETE(_request: NextRequest, { params }: RouteParams) {
      return withEntity(params, async (db, existing) => {
        const deleted = await del(db, existing.id);
        return deleted ? jsonResponse({ deleted: true }) : notFoundResponse(entityName);
      });
    },
  };
}
