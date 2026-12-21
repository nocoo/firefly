import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { NextRequest } from "next/server";
import type { Human } from "@/models/types";
import { hashNormalizedEmail } from "@/lib/human-profile";

vi.mock("@/lib/db", () => ({ getDb: vi.fn() }));
vi.mock("@/data/entities/human", () => ({
  listPublicHumans: vi.fn(),
  normalizeHumanEmail: (email: string | null | undefined) => email?.trim().toLowerCase() || null,
}));

import { getDb } from "@/lib/db";
import { listPublicHumans } from "@/data/entities/human";
import { GET } from "./route";

const publicHuman: Human = {
  id: "human-1",
  name: "Li Zheng",
  slug: "li-zheng",
  description: null,
  email: "li@example.com",
  profile_public: 1,
  avatar_version: "v1",
  created_at: 1_700_000_000,
  updated_at: 1_700_000_000,
};
const req = (query: string) => new NextRequest(`http://localhost/api/authors/profile${query}`);

describe("GET /api/authors/profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("R2_PUBLIC_URL", "https://cdn.test");
    vi.stubEnv("R2_KEY_PREFIX", "");
    vi.mocked(getDb).mockReturnValue({} as never);
    vi.mocked(listPublicHumans).mockResolvedValue([publicHuman]);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    "?email=li@example.com",
    `?email=other@example.com&hash=${hashNormalizedEmail("li@example.com")}`,
  ])("returns name and avatar for %s", async (query) => {
    const res = await GET(req(query));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      name: "Li Zheng",
      avatar: "https://cdn.test/humans/human-1/v1/avatar-80.jpg",
    });
    expect(listPublicHumans).toHaveBeenCalledTimes(1);
    expect(listPublicHumans.toString()).not.toContain("ai_agent");
  });

  it("returns empty payload when human is not public", async () => {
    vi.mocked(listPublicHumans).mockResolvedValue([]);
    const res = await GET(req("?email=li@example.com"));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ name: null, avatar: null });
  });

  it.each(["?email=li@example.com&hash=", ""])(
    "returns empty payload without querying DB for %j",
    async (query) => {
      const res = await GET(req(query));
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ name: null, avatar: null });
      expect(listPublicHumans).not.toHaveBeenCalled();
    },
  );
});
