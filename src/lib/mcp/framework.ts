import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { Db } from "@/lib/db";

type Args = Record<string, unknown>;
type ZodShape = Record<string, z.ZodType>;

export interface ToolContext {
  db: Db;
}

export interface DataLayer<T> {
  list: (db: Db, opts?: unknown) => Promise<T[] | { items: T[]; total: number }>;
  getById: (db: Db, id: string, args?: unknown) => Promise<T | null>;
  getBySlug: (db: Db, slug: string, args?: unknown) => Promise<T | null>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous entity create inputs
  create: (db: Db, input: any) => Promise<T>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous entity update inputs
  update: (db: Db, id: string, input: any) => Promise<T | null>;
  delete: (db: Db, id: string, args?: unknown) => Promise<boolean>;
}

export interface EntityHooks<T> {
  afterGet?: (ctx: ToolContext, entity: T) => Promise<unknown>;
  afterCreate?: (ctx: ToolContext, entity: T, args: Args) => Promise<void>;
  afterUpdate?: (ctx: ToolContext, entity: T, args: Args) => Promise<void>;
  mapCreateInput?: (args: Args) => Args;
  mapUpdateInput?: (args: Args) => Args;
}

export interface ProjectionConfig {
  omit: string[];
  groups: Record<string, string[]>;
}

export interface ExtraToolDef {
  name: string;
  description: string;
  schema: ZodShape;
  handler: (ctx: ToolContext, args: Args) => Promise<CallToolResult>;
}

export type CrudOp = "list" | "get" | "create" | "update" | "delete";

export interface EntityConfig<T = unknown> {
  name: string;
  display: string;
  plural?: string;
  dataLayer: DataLayer<T>;
  schemas: {
    list?: ZodShape;
    get?: ZodShape;
    create: ZodShape;
    update: ZodShape;
    delete?: ZodShape;
  };
  descriptions?: Partial<Record<CrudOp, string>>;
  hooks?: EntityHooks<T>;
  projection?: ProjectionConfig;
  extraTools?: ExtraToolDef[];
}

export type IdOrSlug = { id?: string | undefined; slug?: string | undefined };
export interface RegisterOptions {
  disabledOps?: CrudOp[];
}

export const ok = (data: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
});

export const error = (message: string): CallToolResult => ({
  content: [{ type: "text", text: message }],
  isError: true,
});

export async function resolveIdOrSlug<T>(
  db: Db,
  args: IdOrSlug,
  getById: (db: Db, id: string) => Promise<T | null>,
  getBySlug: (db: Db, slug: string) => Promise<T | null>,
  displayName = "Entity",
): Promise<T | { error: string }> {
  const { id, slug } = args;
  if (id && slug) return { error: "Provide either id or slug, not both." };
  if (id) return (await getById(db, id)) ?? { error: `${displayName} not found: ${id}` };
  if (slug) return (await getBySlug(db, slug)) ?? { error: `${displayName} not found: ${slug}` };
  return { error: "Either id or slug is required." };
}

export function projectFields<T extends Args>(
  record: T,
  config: ProjectionConfig,
  include?: string[],
): Args {
  if (include?.includes("full")) return { ...record };
  const included = new Set((include ?? []).flatMap((k) => config.groups[k] ?? []));
  const omit = new Set(config.omit.filter((k) => !included.has(k)));
  return Object.fromEntries(Object.entries(record).filter(([k]) => !omit.has(k)));
}

export function renameKeys(args: Args, map: Record<string, string>): Args {
  const out: Args = {};
  for (const [k, v] of Object.entries(args)) {
    if (Object.hasOwn(map, k)) {
      if (v !== undefined) out[map[k]] = v;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function createCrudHandlers<T extends { id: string }>(config: EntityConfig<T>) {
  const { dataLayer, hooks, projection, display } = config;
  const plural = config.plural ?? `${config.name}s`;
  const project = (items: T[], include?: string[]) =>
    projection ? items.map((i) => projectFields(i as Args, projection, include)) : items;
  const resolve = (db: Db, args: IdOrSlug & Args) =>
    resolveIdOrSlug(
      db,
      args,
      (d, id) => dataLayer.getById(d, id, args),
      (d, slug) => dataLayer.getBySlug(d, slug, args),
      display,
    );

  async function bestEffort(label: string, fn: () => Promise<void>) {
    try {
      await fn();
    } catch (err) {
      console.error(`[MCP] ${display} ${label} hook failed (best-effort):`, err);
    }
  }

  return {
    async handleList(ctx: ToolContext, args: Args): Promise<CallToolResult> {
      const result = await dataLayer.list(ctx.db, args);
      const include = args.include as string[] | undefined;
      if (result && typeof result === "object" && "items" in result) {
        return ok({ [plural]: project(result.items, include), total: result.total });
      }
      return ok(project(result, include));
    },
    async handleGet(ctx: ToolContext, args: IdOrSlug & Args): Promise<CallToolResult> {
      const resolved = await resolve(ctx.db, args);
      if ("error" in resolved) return error(resolved.error);
      return ok(hooks?.afterGet ? await hooks.afterGet(ctx, resolved) : resolved);
    },
    async handleCreate(ctx: ToolContext, args: Args): Promise<CallToolResult> {
      const entity = await dataLayer.create(
        ctx.db,
        hooks?.mapCreateInput ? hooks.mapCreateInput(args) : args,
      );
      const afterCreate = hooks?.afterCreate;
      if (afterCreate) await bestEffort("afterCreate", () => afterCreate(ctx, entity, args));
      return ok(entity);
    },
    async handleUpdate(ctx: ToolContext, args: IdOrSlug & Args): Promise<CallToolResult> {
      const resolved = await resolve(ctx.db, args);
      if ("error" in resolved) return error(resolved.error);
      const { id: _id, slug: _slug, ...fields } = args;
      const updated = await dataLayer.update(
        ctx.db,
        resolved.id,
        hooks?.mapUpdateInput ? hooks.mapUpdateInput(fields) : fields,
      );
      if (!updated) return error(`${display} not found: ${resolved.id}`);
      const afterUpdate = hooks?.afterUpdate;
      if (afterUpdate) await bestEffort("afterUpdate", () => afterUpdate(ctx, updated, fields));
      return ok(updated);
    },
    async handleDelete(ctx: ToolContext, args: IdOrSlug & Args): Promise<CallToolResult> {
      const resolved = await resolve(ctx.db, args);
      if ("error" in resolved) return error(resolved.error);
      await dataLayer.delete(ctx.db, resolved.id, args);
      return ok({ deleted: true });
    },
  };
}

const ID_OR_SLUG: ZodShape = { id: z.string().optional(), slug: z.string().optional() };
const INCLUDE_FIELD: ZodShape = {
  include: z
    .array(z.string())
    .optional()
    .describe("Opt-in fields excluded by default. Use 'full' for all fields."),
};

export function registerEntity<T extends { id: string }>(
  server: McpServer,
  config: EntityConfig<T>,
  ctx: ToolContext,
  options?: RegisterOptions,
): void {
  const plural = config.plural ?? `${config.name}s`;
  const h = createCrudHandlers(config);
  const disabled = new Set(options?.disabledOps ?? []);
  const d = config.descriptions;
  const s = config.schemas;
  const reg = (
    op: CrudOp | null,
    name: string,
    desc: string,
    schema: ZodShape,
    cb: (a: Args) => Promise<CallToolResult>,
  ) => {
    if (op && disabled.has(op)) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Zod v4 ShapeOutput + exactOptionalPropertyTypes mismatch with SDK tool overloads
    server.tool(name, desc, schema as any, cb as any);
  };

  reg(
    "list",
    `list_${plural}`,
    d?.list ?? `List all ${plural}.`,
    { ...s.list, ...(config.projection ? INCLUDE_FIELD : {}) },
    (a) => h.handleList(ctx, a),
  );
  reg(
    "get",
    `get_${config.name}`,
    d?.get ?? `Get a single ${config.display} by id or slug (exactly one required).`,
    { ...ID_OR_SLUG, ...s.get },
    (a) => h.handleGet(ctx, a as IdOrSlug & Args),
  );
  reg(
    "create",
    `create_${config.name}`,
    d?.create ?? `Create a new ${config.display}.`,
    s.create,
    (a) => h.handleCreate(ctx, a),
  );
  reg(
    "update",
    `update_${config.name}`,
    d?.update ?? `Update an existing ${config.display} by id or slug (exactly one required).`,
    { ...ID_OR_SLUG, ...s.update },
    (a) => h.handleUpdate(ctx, a as IdOrSlug & Args),
  );
  reg(
    "delete",
    `delete_${config.name}`,
    d?.delete ?? `Delete a ${config.display} by id or slug (exactly one required). Irreversible.`,
    { ...ID_OR_SLUG, ...s.delete },
    (a) => h.handleDelete(ctx, a as IdOrSlug & Args),
  );
  for (const extra of config.extraTools ?? []) {
    reg(null, extra.name, extra.description, extra.schema, (a) => extra.handler(ctx, a));
  }
}
