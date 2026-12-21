import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { Human, HumanWithMeta } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import { invalidatePublicContent, readPublicContent } from "@/data/core/public-cache";
import {
  createHuman,
  deleteHuman,
  getDefaultHuman,
  getHumanByEmail,
  getHumanBySlug,
  listHumans,
  listPublicHumans,
  normalizeHumanEmail,
  updateHuman,
  updateHumanAvatarVersion,
} from "./human";

vi.hoisted(() => {
  vi.resetModules();
});

const sample: Human = {
  id: "human-1",
  name: "Li Zheng",
  slug: "li-zheng",
  description: null,
  email: "li@example.com",
  profile_public: 0,
  avatar_version: null,
  created_at: 100,
  updated_at: 100,
};

describe("human entity", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it.each([
    ["  A@Example.COM ", "a@example.com"],
    ["", null],
    ["   ", null],
    [null, null],
    [undefined, null],
  ])("normalizeHumanEmail(%j) -> %j", (input, expected) => {
    expect(normalizeHumanEmail(input)).toBe(expected);
  });

  it("creates human with normalized email and profilePublic flag, and throws if reload fails", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(sample)
      .mockResolvedValueOnce(sample)
      .mockResolvedValueOnce(null);

    expect(
      await createHuman(db, {
        name: "Li Zheng",
        slug: "li-zheng",
        email: "  LI@Example.COM ",
        profilePublic: true,
      }),
    ).toEqual(sample);
    expect(vi.mocked(db.execute).mock.calls[0][1]).toContain("li@example.com");
    expect(vi.mocked(db.execute).mock.calls[0][1]).toContain(1);

    await createHuman(db, { name: "Li", slug: "li" });
    expect(vi.mocked(db.execute).mock.calls[1][1]).toContain(0);

    await expect(createHuman(db, { name: "Ghost", slug: "ghost" })).rejects.toThrow(
      /Failed to retrieve human/,
    );
  });

  it("queries by slug, normalized email, listHumans, and listPublicHumans", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(sample);
    await getHumanBySlug(db, "li-zheng");
    expect(vi.mocked(db.firstOrNull).mock.calls[0][0]).toContain("slug = ?");

    await getHumanByEmail(db, "  LI@Example.COM ");
    expect(vi.mocked(db.firstOrNull).mock.calls[1][1]).toEqual(["li@example.com"]);
    expect(await getHumanByEmail(db, "   ")).toBeNull();

    const row: HumanWithMeta = { ...sample, post_count: 2, is_default: 1 };
    vi.mocked(db.query)
      .mockResolvedValueOnce({ results: [row], meta: { changes: 0, duration: 1 } })
      .mockResolvedValueOnce({ results: [sample], meta: { changes: 0, duration: 1 } });
    expect((await listHumans(db))[0].is_default).toBe(1);
    expect(await listPublicHumans(db)).toEqual([sample]);
  });

  it("updates fields, normalizes email, invalidates public cache, and short-circuits on empty", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sample);

    for (const profilePublic of [true, false]) {
      invalidatePublicContent();
      await expect(readPublicContent(["human-proof"], async () => null)).resolves.toBeNull();
      await updateHuman(db, sample.id, {
        name: "New",
        slug: "new",
        description: null,
        email: " B@Example.COM ",
        profilePublic,
      });
      await expect(readPublicContent(["human-proof"], async () => "fresh")).resolves.toBe("fresh");
    }

    vi.mocked(db.execute).mockClear();
    expect(await updateHuman(db, "human-1", {})).toEqual(sample);
    expect(db.execute).not.toHaveBeenCalled();

    await updateHumanAvatarVersion(db, "human-1", "v2");
    expect(vi.mocked(db.execute).mock.calls[0][0]).toContain("avatar_version");
  });

  it("getDefaultHuman supports explicit id, null, unset setting, and loaded human", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sample);
    expect(await getDefaultHuman(db, "human-1")).toEqual(sample);
    expect(await getDefaultHuman(db, null)).toBeNull();

    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ default_human_id: "human-1" })
      .mockResolvedValueOnce(sample);
    expect(await getDefaultHuman(db)).toBeNull();
    expect(await getDefaultHuman(db)).toEqual(sample);
  });

  it.each([
    ["not_found", [null], 0, { success: false, reason: "not_found" }],
    ["last_human (null count)", [sample, null], 0, { success: false, reason: "last_human" }],
    [
      "is_default",
      [sample, { count: 2 }, { default_human_id: "human-1" }],
      0,
      { success: false, reason: "is_default" },
    ],
    [
      "has_posts",
      [sample, { count: 2 }, { default_human_id: "human-2" }, { count: 4 }],
      0,
      { success: false, reason: "has_posts", postCount: 4 },
    ],
    [
      "deletes when allowed (null post count)",
      [sample, { count: 2 }, { default_human_id: "human-2" }, null],
      1,
      { success: true },
    ],
    [
      "returns false if 0 rows deleted",
      [sample, { count: 2 }, { default_human_id: "human-2" }, { count: 0 }],
      0,
      { success: false },
    ],
  ])("deleteHuman %s", async (_label, lookups, changes, expected) => {
    for (const val of lookups) vi.mocked(db.firstOrNull).mockResolvedValueOnce(val);
    vi.mocked(db.execute).mockResolvedValue({ changes, duration: 1 });
    expect(await deleteHuman(db, "human-1")).toEqual(expected as never);
  });
});
