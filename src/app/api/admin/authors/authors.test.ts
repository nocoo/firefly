import { describe, it, expect, vi, beforeEach } from "bun:test";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: vi.fn() }));
vi.mock("@/data/entities/human", () => ({
  createHuman: vi.fn(),
  getHumanById: vi.fn(),
  getHumanBySlug: vi.fn(),
  getHumanByEmail: vi.fn(),
  updateHuman: vi.fn(),
  deleteHuman: vi.fn(),
  listHumans: vi.fn(),
}));
vi.mock("@/data/settings", () => ({ updateDefaultHumanId: vi.fn() }));

import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  createHuman,
  getHumanById,
  getHumanByEmail,
  getHumanBySlug,
  updateHuman,
  deleteHuman,
} from "@/data/entities/human";
import { updateDefaultHumanId } from "@/data/settings";
import { POST } from "./route";
import { PATCH, DELETE } from "./[id]/route";

const now = Math.floor(Date.now() / 1000);
const mockHuman = {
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
const ctx = { params: Promise.resolve({ id: "human-1" }) };
const jsonReq = (path: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost/api/admin/authors${path}`, {
    method,
    ...(body !== undefined && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { email: "a@b.com" } } as never);
  vi.mocked(getDb).mockReturnValue({} as never);
  vi.mocked(getHumanBySlug).mockResolvedValue(null);
  vi.mocked(getHumanByEmail).mockResolvedValue(null);
});

describe("/api/admin/authors", () => {
  it("POST creates a human passing email through and rejects duplicate slugs", async () => {
    vi.mocked(createHuman).mockResolvedValue(mockHuman);
    const created = await POST(
      jsonReq("", "POST", { name: "Li Zheng", slug: "li-zheng", email: "  LI@Example.COM " }),
    );
    expect(created.status).toBe(201);
    expect(createHuman).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ name: "Li Zheng", slug: "li-zheng", email: "  LI@Example.COM " }),
    );

    vi.mocked(createHuman).mockClear();
    vi.mocked(getHumanBySlug).mockResolvedValue(mockHuman);
    const dup = await POST(jsonReq("", "POST", { name: "Other", slug: "li-zheng" }));
    expect(dup.status).toBe(400);
    expect(createHuman).not.toHaveBeenCalled();
  });

  it("PATCH sets the default human without rewriting other fields", async () => {
    vi.mocked(getHumanById).mockResolvedValue(mockHuman);
    vi.mocked(updateHuman).mockResolvedValue(mockHuman);
    vi.mocked(updateDefaultHumanId).mockResolvedValue({} as never);

    const res = await PATCH(jsonReq("/human-1", "PATCH", { is_default: true }), ctx);
    expect(res.status).toBe(200);
    expect(updateDefaultHumanId).toHaveBeenCalledWith({}, "human-1");
  });

  it("DELETE returns 409 when the human still has posts", async () => {
    vi.mocked(deleteHuman).mockResolvedValue({ success: false, reason: "has_posts", postCount: 3 });
    const res = await DELETE(jsonReq("/human-1", "DELETE"), ctx);
    expect(res.status).toBe(409);
  });
});
