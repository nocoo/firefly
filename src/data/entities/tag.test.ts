import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { Tag } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import {
  createTag,
  deleteTag,
  getTagById,
  getTagBySlug,
  invalidateTagCache,
  listTags,
  updateTag,
} from "./tag";

const sample: Tag = {
  id: "tag-1",
  name: "TypeScript",
  slug: "typescript",
  post_count: 10,
  created_at: 100,
  updated_at: 100,
};

describe("tag entity", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
    invalidateTagCache();
  });

  it("wires taxonomy CRUD for tags table and name ASC ordering", async () => {
    vi.mocked(db.query).mockResolvedValue({ results: [sample], meta: { changes: 0, duration: 1 } });
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sample);

    expect(await listTags(db)).toEqual([sample]);
    expect(vi.mocked(db.query).mock.calls[0][0]).toBe("SELECT * FROM tags ORDER BY name ASC");
    await getTagBySlug(db, "typescript");
    await getTagById(db, "tag-1");
    await createTag(db, { name: "React", slug: "react" });
    expect(vi.mocked(db.execute).mock.calls[0][1]?.slice(1, 3)).toEqual(["React", "react"]);
    await updateTag(db, "tag-1", { name: "TS", slug: "ts" });
    expect(vi.mocked(db.execute).mock.calls[1][0]).toContain("UPDATE tags SET");
    expect(await deleteTag(db, "tag-1")).toBe(true);
  });
});
