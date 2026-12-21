import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { Attachment } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import {
  associateMedia,
  createMedia,
  deleteMedia,
  getMediaById,
  listMedia,
  listMediaYears,
  type ListMediaOptions,
} from "./media";

const sample: Attachment = {
  id: "att-1",
  filename: "photo.jpg",
  r2_key: "uploads/2026/photo.jpg",
  mime_type: "image/jpeg",
  size: 12345,
  width: 800,
  height: 600,
  alt_text: null,
  post_id: null,
  wp_id: null,
  created_at: 100,
};

describe("media entity", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it.each<[string, ListMediaOptions, string, unknown]>([
    ["defaults", {}, "ORDER BY created_at DESC", 24],
    ["postId", { postId: "post-1" }, "post_id = ?", "post-1"],
    ["search", { search: "photo" }, "filename LIKE ?", "%photo%"],
    ["mimeType", { mimeType: "image/" }, "mime_type LIKE ?", "image/%"],
    [
      "year",
      { year: 2026 },
      "created_at >= ? AND created_at < ?",
      Math.floor(new Date(2026, 0, 1).getTime() / 1000),
    ],
    [
      "year + month",
      { year: 2026, month: 3 },
      "created_at >= ?",
      Math.floor(new Date(2026, 2, 1).getTime() / 1000),
    ],
    ["custom sort", { sortBy: "filename", sortOrder: "asc" }, "ORDER BY filename ASC", 24],
    ["invalid sort fallback", { sortBy: "hacked" as "created_at" }, "ORDER BY created_at DESC", 24],
    ["clamps pageSize", { pageSize: 999 }, "LIMIT ? OFFSET ?", 250],
  ])("listMedia %s", async (_label, opts, sqlPart, paramVal) => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ cnt: 1 });
    vi.mocked(db.query).mockResolvedValue({ results: [sample], meta: { changes: 0, duration: 1 } });
    const res = await listMedia(db, opts);
    expect(res).toEqual({ media: [sample], total: 1 });
    const [sql, params] = vi.mocked(db.query).mock.calls[0];
    expect(sql).toContain(sqlPart);
    expect(params).toContain(paramVal);
  });

  it("listMedia defaults total to 0 when count query returns null", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(null);
    vi.mocked(db.query).mockResolvedValue({ results: [], meta: { changes: 0, duration: 1 } });
    expect((await listMedia(db)).total).toBe(0);
  });

  it("gets, creates (with defaults & throw), and deletes media", async () => {
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(sample)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(sample)
      .mockResolvedValueOnce(null);
    vi.mocked(db.execute)
      .mockResolvedValueOnce({ changes: 1, duration: 1 })
      .mockResolvedValueOnce({ changes: 1, duration: 1 })
      .mockResolvedValueOnce({ changes: 1, duration: 1 })
      .mockResolvedValueOnce({ changes: 0, duration: 0 });

    expect(await getMediaById(db, "att-1")).toEqual(sample);
    expect(await getMediaById(db, "nope")).toBeNull();

    expect(
      await createMedia(db, {
        filename: "photo.jpg",
        r2Key: "uploads/photo.jpg",
        mimeType: "image/jpeg",
      }),
    ).toEqual(sample);
    expect(vi.mocked(db.execute).mock.calls[0][1]?.slice(4, 8)).toEqual([null, null, null, null]);

    await expect(
      createMedia(db, { filename: "x", r2Key: "k", mimeType: "image/png" }),
    ).rejects.toThrow(/Failed to retrieve Attachment/);

    expect(await deleteMedia(db, "att-1")).toBe(true);
    expect(await deleteMedia(db, "nope")).toBe(false);
  });

  it("associates media and lists distinct years", async () => {
    expect(await associateMedia(db, [], "post-1")).toBe(0);
    expect(db.execute).not.toHaveBeenCalled();

    vi.mocked(db.execute).mockResolvedValue({ changes: 2, duration: 1 });
    expect(await associateMedia(db, ["a1", "a2"], "post-1")).toBe(2);
    expect(vi.mocked(db.execute).mock.calls[0][1]).toEqual(["post-1", "a1", "a2"]);

    vi.mocked(db.query).mockResolvedValue({
      results: [{ year: 2026, count: 10 }],
      meta: { changes: 0, duration: 1 },
    });
    expect(await listMediaYears(db)).toEqual([{ year: 2026, count: 10 }]);
  });
});
