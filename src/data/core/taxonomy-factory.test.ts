import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import { createTaxonomyEntity } from "./taxonomy-factory";

interface Widget {
  id: string;
  name: string;
  slug: string;
  created_at: number;
  updated_at: number;
}
interface CreateWidgetInput {
  name: string;
  slug: string;
}
interface UpdateWidgetInput {
  name?: string;
  slug?: string;
}

const sample: Widget = { id: "w-1", name: "Gear", slug: "gear", created_at: 100, updated_at: 100 };
const listRes = { results: [sample], meta: { changes: 0, duration: 1 } };

function makeEntity() {
  return createTaxonomyEntity<Widget, CreateWidgetInput, UpdateWidgetInput>({
    table: "widgets",
    entityName: "Widget",
    fields: { name: "name", slug: "slug" },
    orderBy: "name ASC",
    cacheTtl: 60_000,
    insertColumns: ["id", "name", "slug", "created_at", "updated_at"],
    buildInsertParams: (id, input, now) => [id, input.name, input.slug, now, now],
  });
}

describe("createTaxonomyEntity", () => {
  let db: Db;
  let entity: ReturnType<typeof makeEntity>;

  beforeEach(() => {
    db = createMockDb();
    entity = makeEntity();
  });

  it("lists with ORDER BY, caches, bypasses when useCache=false, and invalidates", async () => {
    vi.mocked(db.query).mockResolvedValue(listRes);
    expect(await entity.list(db)).toEqual([sample]);
    expect(vi.mocked(db.query).mock.calls[0][0]).toBe("SELECT * FROM widgets ORDER BY name ASC");
    await entity.list(db);
    expect(db.query).toHaveBeenCalledOnce();
    await entity.list(db, false);
    expect(db.query).toHaveBeenCalledTimes(2);
    entity.invalidateCache();
    await entity.list(db);
    expect(db.query).toHaveBeenCalledTimes(3);
  });

  it.each([["getBySlug", "slug", "gear"] as const, ["getById", "id", "w-1"] as const])(
    "%s queries by %s and returns null when absent",
    async (method, col, arg) => {
      vi.mocked(db.firstOrNull).mockResolvedValueOnce(sample).mockResolvedValueOnce(null);
      expect(await entity[method](db, arg)).toEqual(sample);
      expect(db.firstOrNull).toHaveBeenCalledWith(`SELECT * FROM widgets WHERE ${col} = ?`, [arg]);
      expect(await entity[method](db, "missing")).toBeNull();
    },
  );

  it("creates, invalidates cache, and throws if post-insert fetch returns null", async () => {
    vi.mocked(db.query).mockResolvedValue(listRes);
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sample).mockResolvedValueOnce(null);

    await entity.list(db);
    expect(await entity.create(db, { name: "Gear", slug: "gear" })).toEqual(sample);
    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toBe(
      "INSERT INTO widgets (id, name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    );
    expect(params?.slice(1, 3)).toEqual(["Gear", "gear"]);
    await entity.list(db);
    expect(db.query).toHaveBeenCalledTimes(2);

    await expect(entity.create(db, { name: "X", slug: "x" })).rejects.toThrow(
      /Failed to retrieve Widget .+ after creation/,
    );
  });

  it("updates mapped fields, invalidates cache, and short-circuits on no-op", async () => {
    vi.mocked(db.query).mockResolvedValue(listRes);
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValue({ ...sample, name: "Cog" });

    await entity.list(db);
    expect((await entity.update(db, "w-1", { name: "Cog" }))?.name).toBe("Cog");
    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toBe("UPDATE widgets SET name = ?, updated_at = ? WHERE id = ?");
    expect(params?.[0]).toBe("Cog");
    expect(params?.[2]).toBe("w-1");
    await entity.list(db);
    expect(db.query).toHaveBeenCalledTimes(2);

    vi.mocked(db.execute).mockClear();
    expect(await entity.update(db, "w-1", {})).toEqual({ ...sample, name: "Cog" });
    expect(
      await entity.update(db, "w-1", { extra: "ignored" } as unknown as UpdateWidgetInput),
    ).toEqual({ ...sample, name: "Cog" });
    expect(db.execute).not.toHaveBeenCalled();
  });

  it.each([
    [1, true, 2],
    [0, false, 1],
  ])("delete with changes=%i returns %s and query count=%i", async (changes, expected, queries) => {
    vi.mocked(db.query).mockResolvedValue(listRes);
    vi.mocked(db.execute).mockResolvedValue({ changes, duration: 1 });
    await entity.list(db);
    expect(await entity.delete(db, "w-1")).toBe(expected);
    expect(db.execute).toHaveBeenCalledWith("DELETE FROM widgets WHERE id = ?", ["w-1"]);
    await entity.list(db);
    expect(db.query).toHaveBeenCalledTimes(queries);
  });
});
