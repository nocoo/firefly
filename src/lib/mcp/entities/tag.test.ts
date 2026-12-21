import { describe, it, expect, vi } from "bun:test";
import { createMockDb } from "@/data/core/test-utils";

vi.hoisted(() => {
  vi.resetModules();
});

import { getTagById, getTagBySlug, createTag, updateTag, deleteTag } from "@/data/entities/tag";
import { tagEntity } from "./tag";

describe("tagEntity", () => {
  it("defines tag metadata and wires dataLayer", async () => {
    expect(tagEntity.name).toBe("tag");
    expect(tagEntity.display).toBe("Tag");
    expect(tagEntity.plural).toBeUndefined();
    expect(tagEntity.dataLayer.getById).toBe(getTagById);
    expect(tagEntity.dataLayer.getBySlug).toBe(getTagBySlug);
    expect(tagEntity.dataLayer.create).toBe(createTag);
    expect(tagEntity.dataLayer.update).toBe(updateTag);
    expect(tagEntity.dataLayer.delete).toBe(deleteTag);

    const db = createMockDb();
    vi.mocked(db.query).mockResolvedValue({ results: [], meta: { changes: 0, duration: 0 } });
    await tagEntity.dataLayer.list(db);
  });

  it.each([
    [
      { new_slug: "js", name: "JS" },
      { slug: "js", name: "JS" },
    ],
    [{ name: "TypeScript" }, { name: "TypeScript" }],
  ])("mapUpdateInput(%o) -> %o", (input, expected) => {
    expect(tagEntity.hooks?.mapUpdateInput?.(input)).toEqual(expected);
  });
});
