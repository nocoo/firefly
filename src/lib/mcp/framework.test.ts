import { describe, it, expect, vi, beforeEach } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { createMockDb } from "@/data/core/test-utils";
import type { Db } from "@/lib/db";
import {
  ok,
  error,
  resolveIdOrSlug,
  projectFields,
  renameKeys,
  createCrudHandlers,
  registerEntity,
  type DataLayer,
  type EntityConfig,
  type ProjectionConfig,
  type ToolContext,
} from "./framework";

const parse = (r: CallToolResult) => JSON.parse((r.content[0] as { text: string }).text);
const expectErr = (r: CallToolResult, sub: string) => {
  expect(r.isError).toBe(true);
  expect((r.content[0] as { text: string }).text).toContain(sub);
};

interface Item {
  id: string;
  name: string;
  slug: string;
  heavy: string;
  extra?: string;
}

const item1: Item = { id: "e-1", name: "Alpha", slug: "alpha", heavy: "big" };
const item2: Item = { id: "e-2", name: "Beta", slug: "beta", heavy: "bigger" };
const proj: ProjectionConfig = {
  omit: ["heavy", "extra"],
  groups: { heavy: ["heavy"], extra: ["extra"] },
};

function makeDataLayer(overrides?: Partial<DataLayer<Item>>) {
  return {
    list: vi.fn(async () => [item1, item2]),
    getById: vi.fn(async (_db: Db, id: string) => [item1, item2].find((e) => e.id === id) ?? null),
    getBySlug: vi.fn(
      async (_db: Db, s: string) => [item1, item2].find((e) => e.slug === s) ?? null,
    ),
    create: vi.fn(async () => item1),
    update: vi.fn(async () => ({ ...item1, name: "Updated" }) as Item | null),
    delete: vi.fn(async () => true),
    ...overrides,
  };
}

const makeConfig = (overrides?: Partial<EntityConfig<Item>>): EntityConfig<Item> => ({
  name: "widget",
  display: "Widget",
  dataLayer: makeDataLayer(),
  schemas: { create: { name: z.string() }, update: { name: z.string().optional() } },
  ...overrides,
});

describe("response, resolve, projection, renameKeys", () => {
  const db = createMockDb();
  const byId = async (_: Db, id: string) => (id === "1" ? { id: "1" } : null);
  const bySlug = async (_: Db, slug: string) => (slug === "a" ? { id: "1" } : null);
  const rec = { id: "1", name: "A", heavy: "h", extra: "e" };

  it.each([{ a: 1 }, [1, 2], null])("ok serializes %o", (p) => {
    const r = ok(p);
    expect(r.isError).toBeUndefined();
    expect(parse(r)).toEqual(p);
  });

  it("error sets isError", () => expectErr(error("boom"), "boom"));

  it.each([
    [{ id: "1" }, undefined, { id: "1" }],
    [{ slug: "a" }, undefined, { id: "1" }],
    [{ id: "", slug: "a" }, undefined, { id: "1" }],
    [{ id: "1", slug: "" }, undefined, { id: "1" }],
    [{ id: "1", slug: "a" }, undefined, { error: "Provide either id or slug, not both." }],
    [{}, undefined, { error: "Either id or slug is required." }],
    [{ id: "x" }, undefined, { error: "Entity not found: x" }],
    [{ slug: "x" }, "Tag", { error: "Tag not found: x" }],
  ])("resolveIdOrSlug %o (%s)", async (args, display, expected) => {
    expect(await resolveIdOrSlug(db, args, byId, bySlug, display)).toEqual(expected);
  });

  it.each([
    [undefined, { id: "1", name: "A" }],
    [["heavy"], { id: "1", name: "A", heavy: "h" }],
    [["heavy", "extra"], rec],
    [["full"], rec],
    [["unknown"], { id: "1", name: "A" }],
  ])("projectFields include=%o", (include, expected) => {
    expect(projectFields(rec, proj, include)).toEqual(expected);
    expect(rec.heavy).toBe("h");
  });

  it("renameKeys maps present keys, drops undefined mapped keys, keeps unmapped", () => {
    expect(
      renameKeys(
        { new_slug: "s", tag_ids: undefined, category_id: null, title: "T" },
        { new_slug: "slug", tag_ids: "tagIds", category_id: "categoryId" },
      ),
    ).toEqual({ slug: "s", categoryId: null, title: "T" });
  });
});

describe("createCrudHandlers", () => {
  let ctx: ToolContext;
  beforeEach(() => {
    ctx = { db: createMockDb() };
  });

  it("handleList supports arrays, paginated results, custom plural, and projection", async () => {
    const simple = createCrudHandlers(makeConfig({ projection: proj }));
    expect(parse(await simple.handleList(ctx, {}))).toEqual([
      { id: "e-1", name: "Alpha", slug: "alpha" },
      { id: "e-2", name: "Beta", slug: "beta" },
    ]);
    expect(parse(await simple.handleList(ctx, { include: ["heavy"] }))[0].heavy).toBe("big");

    const paged = createCrudHandlers(
      makeConfig({
        plural: "items",
        projection: proj,
        dataLayer: makeDataLayer({ list: vi.fn().mockResolvedValue({ items: [item1], total: 5 }) }),
      }),
    );
    expect(parse(await paged.handleList(ctx, {}))).toEqual({
      items: [{ id: "e-1", name: "Alpha", slug: "alpha" }],
      total: 5,
    });

    const plainPaged = createCrudHandlers(
      makeConfig({
        dataLayer: makeDataLayer({ list: vi.fn().mockResolvedValue({ items: [item1], total: 1 }) }),
      }),
    );
    expect(parse(await plainPaged.handleList(ctx, {}))).toEqual({ widgets: [item1], total: 1 });
    expect(parse(await createCrudHandlers(makeConfig()).handleList(ctx, {}))).toHaveLength(2);
  });

  it("handleGet resolves, enriches via afterGet, and reports errors", async () => {
    const { handleGet } = createCrudHandlers(
      makeConfig({ hooks: { afterGet: async (_, e) => ({ ...e, enriched: true }) } }),
    );
    expect(parse(await handleGet(ctx, { id: "e-1" }))).toMatchObject({
      name: "Alpha",
      enriched: true,
    });
    expect(parse(await handleGet(ctx, { slug: "beta" }))).toMatchObject({ name: "Beta" });
    expectErr(await handleGet(ctx, { id: "missing" }), "Widget not found: missing");
    expectErr(await handleGet(ctx, { id: "e-1", slug: "alpha" }), "not both");
    expectErr(await handleGet(ctx, {}), "required");
    expect(parse(await createCrudHandlers(makeConfig()).handleGet(ctx, { id: "e-1" }))).toEqual(
      item1,
    );
  });

  it("handleCreate maps input and runs best-effort afterCreate", async () => {
    const afterCreate = vi.fn().mockRejectedValueOnce(new Error("fail"));
    const cfg = makeConfig({
      hooks: { mapCreateInput: (a) => renameKeys(a, { raw: "mapped" }), afterCreate },
    });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parse(await createCrudHandlers(cfg).handleCreate(ctx, { raw: 1 }))).toEqual(item1);
    expect(cfg.dataLayer.create).toHaveBeenCalledWith(ctx.db, { mapped: 1 });
    expect(afterCreate).toHaveBeenCalledWith(ctx, item1, { raw: 1 });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();

    const plain = makeConfig();
    await createCrudHandlers(plain).handleCreate(ctx, { name: "N" });
    expect(plain.dataLayer.create).toHaveBeenCalledWith(ctx.db, { name: "N" });
  });

  it("handleUpdate strips identifiers, maps input, guards null update, runs best-effort afterUpdate", async () => {
    const afterUpdate = vi.fn().mockRejectedValueOnce(new Error("fail"));
    const cfg = makeConfig({
      hooks: { mapUpdateInput: (a) => renameKeys(a, { new_slug: "slug" }), afterUpdate },
    });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { handleUpdate } = createCrudHandlers(cfg);

    expect(
      parse(await handleUpdate(ctx, { slug: "alpha", new_slug: "a2", name: "U" })),
    ).toMatchObject({ name: "Updated" });
    expect(cfg.dataLayer.update).toHaveBeenCalledWith(ctx.db, "e-1", { slug: "a2", name: "U" });
    expect(afterUpdate).toHaveBeenCalledWith(
      ctx,
      { ...item1, name: "Updated" },
      { new_slug: "a2", name: "U" },
    );
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();

    expectErr(await handleUpdate(ctx, { id: "missing", name: "X" }), "Widget not found: missing");

    const nullAfter = vi.fn();
    const nullUpd = createCrudHandlers(
      makeConfig({
        hooks: { afterUpdate: nullAfter },
        dataLayer: makeDataLayer({ update: vi.fn().mockResolvedValue(null) }),
      }),
    );
    expectErr(await nullUpd.handleUpdate(ctx, { id: "e-1", name: "X" }), "Widget not found: e-1");
    expect(nullAfter).not.toHaveBeenCalled();
  });

  it("handleDelete resolves and deletes or returns error", async () => {
    const cfg = makeConfig();
    const { handleDelete } = createCrudHandlers(cfg);
    expect(parse(await handleDelete(ctx, { slug: "alpha" }))).toEqual({ deleted: true });
    expect(cfg.dataLayer.delete).toHaveBeenCalledWith(ctx.db, "e-1", { slug: "alpha" });
    expectErr(await handleDelete(ctx, { id: "missing" }), "Widget not found: missing");
  });
});

describe("registerEntity", () => {
  const ctx = { db: createMockDb() };

  it("registers CRUD + extra tools, adds include on projection, custom descriptions, delegates callbacks", async () => {
    const server = new McpServer({ name: "t", version: "0.0.1" });
    const spy = vi.spyOn(server, "tool");
    const extraHandler = vi.fn(async () => ok({ ok: true }));
    registerEntity(
      server,
      makeConfig({
        plural: "gadgets",
        projection: proj,
        descriptions: { list: "Custom list" },
        extraTools: [
          { name: "ping", description: "Ping", schema: { x: z.string() }, handler: extraHandler },
        ],
      }),
      ctx,
    );

    expect(spy.mock.calls.map((c) => c[0])).toEqual(
      "list_gadgets get_widget create_widget update_widget delete_widget ping".split(" "),
    );
    expect(spy.mock.calls[0][1]).toBe("Custom list");
    expect(spy.mock.calls[0][2]).toHaveProperty("include");

    for (const call of spy.mock.calls) {
      expect(
        await (call[3] as (a: Record<string, unknown>) => Promise<unknown>)({ id: "e-1", x: "hi" }),
      ).toBeDefined();
    }
    expect(extraHandler).toHaveBeenCalledWith(ctx, { id: "e-1", x: "hi" });
  });

  it("respects disabledOps and default naming", () => {
    const server = new McpServer({ name: "t", version: "0.0.1" });
    const spy = vi.spyOn(server, "tool");
    registerEntity(server, makeConfig(), ctx, { disabledOps: ["update", "delete"] });
    expect(spy.mock.calls.map((c) => c[0])).toEqual([
      "list_widgets",
      "get_widget",
      "create_widget",
    ]);
  });
});
