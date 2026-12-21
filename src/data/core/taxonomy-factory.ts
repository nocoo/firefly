import type { Db } from "@/lib/db";
import { createCache } from "@/lib/cache";
import { buildSetClauses, nowEpoch } from "@/data/core/sql";
import { invalidatePublicContent } from "@/data/core/public-cache";

export interface TaxonomyConfig<_T, CreateInput, _UpdateInput> {
  table: string;
  entityName: string;
  fields: Record<string, string>;
  orderBy: string;
  cacheTtl: number;
  insertColumns: string[];
  buildInsertParams: (id: string, input: CreateInput, now: number) => unknown[];
}

export interface TaxonomyEntity<T, CreateInput, UpdateInput> {
  list: (db: Db, useCache?: boolean) => Promise<T[]>;
  getBySlug: (db: Db, slug: string) => Promise<T | null>;
  getById: (db: Db, id: string) => Promise<T | null>;
  create: (db: Db, input: CreateInput) => Promise<T>;
  update: (db: Db, id: string, input: UpdateInput) => Promise<T | null>;
  delete: (db: Db, id: string) => Promise<boolean>;
  invalidateCache: () => void;
}

export function createTaxonomyEntity<T, CreateInput, UpdateInput extends object>(
  config: TaxonomyConfig<T, CreateInput, UpdateInput>,
): TaxonomyEntity<T, CreateInput, UpdateInput> {
  const { table, entityName, fields, orderBy, cacheTtl, insertColumns, buildInsertParams } = config;
  const cache = createCache<T[]>(cacheTtl);
  const insertSql = `INSERT INTO ${table} (${insertColumns.join(", ")}) VALUES (${insertColumns.map(() => "?").join(", ")})`;

  function invalidateCache(): void {
    cache.invalidate();
    invalidatePublicContent();
  }

  async function list(db: Db, useCache = true): Promise<T[]> {
    if (useCache) {
      const cached = cache.get();
      if (cached) return cached;
    }
    const { results } = await db.query<T>(`SELECT * FROM ${table} ORDER BY ${orderBy}`);
    if (useCache) cache.set(results);
    return results;
  }

  function getBySlug(db: Db, slug: string): Promise<T | null> {
    return db.firstOrNull<T>(`SELECT * FROM ${table} WHERE slug = ?`, [slug]);
  }

  function getById(db: Db, id: string): Promise<T | null> {
    return db.firstOrNull<T>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  }

  async function create(db: Db, input: CreateInput): Promise<T> {
    const id = crypto.randomUUID();
    await db.execute(insertSql, buildInsertParams(id, input, nowEpoch()));
    invalidateCache();
    const row = await getById(db, id);
    if (!row) throw new Error(`Failed to retrieve ${entityName} ${id} after creation`);
    return row;
  }

  async function update(db: Db, id: string, input: UpdateInput): Promise<T | null> {
    const { setClauses, params } = buildSetClauses(input, fields);
    if (setClauses.length === 0) return getById(db, id);
    setClauses.push("updated_at = ?");
    params.push(nowEpoch(), id);
    await db.execute(`UPDATE ${table} SET ${setClauses.join(", ")} WHERE id = ?`, params);
    invalidateCache();
    return getById(db, id);
  }

  async function del(db: Db, id: string): Promise<boolean> {
    const meta = await db.execute(`DELETE FROM ${table} WHERE id = ?`, [id]);
    if (meta.changes > 0) invalidateCache();
    return meta.changes > 0;
  }

  return { list, getBySlug, getById, create, update, delete: del, invalidateCache };
}
