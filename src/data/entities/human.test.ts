import { describe, it, expect, vi, beforeEach } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import {
  createHuman,
  getHumanBySlug,
  getHumanByEmail,
  listHumans,
  updateHuman,
  updateHumanAvatarVersion,
  deleteHuman,
  getHumanPostCount,
  getDefaultHuman,
  listPublicHumans,
  normalizeHumanEmail,
} from "./human";
import type { Human, HumanWithMeta } from "@/models/types";
import { invalidatePublicContent, readPublicContent } from "@/data/core/public-cache";

vi.hoisted(() => {
  vi.resetModules();
});

const now = Math.floor(Date.now() / 1000);

const sampleHuman: Human = {
  id: "human-1",
  name: "Li Zheng",
  slug: "li-zheng",
  description: null,
  email: "li@example.com",
  profile_public: 0,
  avatar_version: null,
  created_at: now,
  updated_at: now,
};

describe("normalizeHumanEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeHumanEmail("  A@Example.COM ")).toBe("a@example.com");
  });

  it("maps empty and whitespace to null", () => {
    expect(normalizeHumanEmail("")).toBeNull();
    expect(normalizeHumanEmail("   ")).toBeNull();
    expect(normalizeHumanEmail(null)).toBeNull();
  });
});

describe("createHuman", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("inserts normalized email and returns the row", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleHuman);

    const result = await createHuman(db, {
      name: "Li Zheng",
      slug: "li-zheng",
      email: "  LI@Example.COM ",
    });

    expect(result.name).toBe("Li Zheng");
    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("INSERT INTO humans");
    expect(params).toContain("li@example.com");
    expect(params).toContain(0);
  });
});

describe("listHumans", () => {
  it("joins default flag and post count", async () => {
    const db = createMockDb();
    const row: HumanWithMeta = { ...sampleHuman, post_count: 2, is_default: 1 };
    vi.mocked(db.query).mockResolvedValue({
      results: [row],
      meta: { changes: 0, duration: 1 },
    });

    const result = await listHumans(db);
    expect(result[0].is_default).toBe(1);
    expect(vi.mocked(db.query).mock.calls[0][0]).toContain("default_human_id");
  });
});

describe("updateHuman", () => {
  it.each([true, false])(
    "refreshes public author details when profile visibility becomes %s",
    async (profilePublic) => {
      const db = createMockDb();
      invalidatePublicContent();
      await expect(readPublicContent(["human-update-proof"], async () => null)).resolves.toBeNull();
      const updated = {
        ...sampleHuman,
        name: "New name",
        slug: "new-slug",
        description: null,
        profile_public: profilePublic ? 1 : 0,
      };
      vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
      vi.mocked(db.firstOrNull).mockResolvedValue(updated);
      expect(
        await updateHuman(db, sampleHuman.id, {
          name: updated.name,
          slug: updated.slug,
          description: null,
          profilePublic,
        }),
      ).toEqual(updated);
      expect(vi.mocked(db.execute).mock.calls[0][1]).toEqual([
        "New name",
        "new-slug",
        null,
        profilePublic ? 1 : 0,
        expect.any(Number),
        sampleHuman.id,
      ]);
      await expect(
        readPublicContent(["human-update-proof"], async () => "visible new details"),
      ).resolves.toBe("visible new details");
    },
  );

  it("normalizes email on update", async () => {
    const db = createMockDb();
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValue({
      ...sampleHuman,
      email: "b@example.com",
    });

    await updateHuman(db, "human-1", { email: " B@Example.COM " });
    const params = vi.mocked(db.execute).mock.calls[0][1] as unknown[];
    expect(params[0]).toBe("b@example.com");
  });

  it("returns the existing row when no fields change", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleHuman);
    const result = await updateHuman(db, "human-1", {});
    expect(result).toEqual(sampleHuman);
    expect(db.execute).not.toHaveBeenCalled();
  });
});

describe("updateHumanAvatarVersion", () => {
  it("writes avatar_version", async () => {
    const db = createMockDb();
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    await updateHumanAvatarVersion(db, "human-1", "v2");
    expect(vi.mocked(db.execute).mock.calls[0][0]).toContain("avatar_version");
  });
});

describe("getHumanBySlug", () => {
  it("queries by slug", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleHuman);
    await getHumanBySlug(db, "li-zheng");
    expect(vi.mocked(db.firstOrNull).mock.calls[0][0]).toContain("slug = ?");
  });
});

describe("getHumanByEmail", () => {
  it("normalizes before lookup", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleHuman);
    await getHumanByEmail(db, "  LI@Example.COM ");
    const [sql, params] = vi.mocked(db.firstOrNull).mock.calls[0];
    expect(sql).toContain("email = ?");
    expect(params).toEqual(["li@example.com"]);
  });

  it("returns null for empty email without querying", async () => {
    const db = createMockDb();
    expect(await getHumanByEmail(db, "   ")).toBeNull();
    expect(db.firstOrNull).not.toHaveBeenCalled();
  });
});

describe("getHumanPostCount", () => {
  it("counts posts by human_id", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull).mockResolvedValue({ count: 3 });
    expect(await getHumanPostCount(db, "human-1")).toBe(3);
  });
});

describe("getDefaultHuman", () => {
  it("uses the ID from cached settings without another settings query", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleHuman);
    expect(await getDefaultHuman(db, "human-1")).toEqual(sampleHuman);
    expect(db.firstOrNull).toHaveBeenCalledOnce();
    expect(vi.mocked(db.firstOrNull).mock.calls[0][0]).toContain("FROM humans");
    vi.clearAllMocks();
    expect(await getDefaultHuman(db, null)).toBeNull();
    expect(db.firstOrNull).not.toHaveBeenCalled();
  });

  it("returns null when default_human_id is unset", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull).mockResolvedValueOnce({ default_human_id: null });
    expect(await getDefaultHuman(db)).toBeNull();
  });

  it("loads the default human row", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce({ default_human_id: "human-1" })
      .mockResolvedValueOnce(sampleHuman);
    expect(await getDefaultHuman(db)).toEqual(sampleHuman);
  });
});

describe("listPublicHumans", () => {
  it("queries only public humans with email", async () => {
    const db = createMockDb();
    vi.mocked(db.query).mockResolvedValue({
      results: [sampleHuman],
      meta: { changes: 0, duration: 1 },
    });
    const result = await listPublicHumans(db);
    expect(result).toHaveLength(1);
    expect(vi.mocked(db.query).mock.calls[0][0]).toContain("profile_public = 1");
  });
});

describe("deleteHuman", () => {
  it("blocks the last human", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(sampleHuman)
      .mockResolvedValueOnce({ count: 1 });
    const result = await deleteHuman(db, "human-1");
    expect(result).toEqual({ success: false, reason: "last_human" });
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("blocks the default human", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(sampleHuman)
      .mockResolvedValueOnce({ count: 2 })
      .mockResolvedValueOnce({ default_human_id: "human-1" });
    const result = await deleteHuman(db, "human-1");
    expect(result.reason).toBe("is_default");
  });

  it("blocks humans with posts", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(sampleHuman)
      .mockResolvedValueOnce({ count: 2 })
      .mockResolvedValueOnce({ default_human_id: "human-2" })
      .mockResolvedValueOnce({ count: 4 });
    const result = await deleteHuman(db, "human-1");
    expect(result).toEqual({
      success: false,
      reason: "has_posts",
      postCount: 4,
    });
  });

  it("deletes when allowed", async () => {
    const db = createMockDb();
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(sampleHuman)
      .mockResolvedValueOnce({ count: 2 })
      .mockResolvedValueOnce({ default_human_id: "human-2" })
      .mockResolvedValueOnce({ count: 0 });
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    const result = await deleteHuman(db, "human-1");
    expect(result.success).toBe(true);
  });
});
