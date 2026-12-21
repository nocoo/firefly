import { describe, it, expect, vi, beforeEach } from "bun:test";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: vi.fn() }));
vi.mock("@/data/entities/ai-agent", () => ({
  createAiAgent: vi.fn(),
  getAiAgentById: vi.fn(),
  getAiAgentBySlug: vi.fn(),
  updateAiAgent: vi.fn(),
  deleteAiAgent: vi.fn(),
}));
vi.mock("@/data/entities/category", () => ({ getCategoryById: vi.fn() }));
vi.mock("@/lib/ai-agent/prompt-generator", () => ({
  generateAgentPrompt: vi.fn(() => "mock prompt"),
}));
vi.mock("@/lib/seo", () => ({ SITE_URL: "https://example.com" }));

import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  createAiAgent,
  getAiAgentById,
  getAiAgentBySlug,
  updateAiAgent,
  deleteAiAgent,
} from "@/data/entities/ai-agent";
import { getCategoryById } from "@/data/entities/category";
import { POST } from "./route";
import { PATCH, DELETE } from "./[id]/route";

const now = Math.floor(Date.now() / 1000);
const mockDb = {};
const mockAgent = {
  id: "agent-1",
  name: "Test Agent",
  slug: "test-agent",
  description: null,
  category_id: "cat-1",
  avatar_version: null,
  created_at: now,
  updated_at: now,
};
const mockCategory = {
  id: "cat-1",
  name: "Test Category",
  slug: "test-category",
  description: null,
  sort_order: 0,
  post_count: 0,
  created_at: now,
  updated_at: now,
};
const ctx = (id = "agent-1") => ({ params: Promise.resolve({ id }) });
const req = (path: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost/api/admin/ai-agents${path}`, {
    method,
    ...(body !== undefined && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { email: "admin@example.com" } } as never);
  vi.mocked(getDb).mockReturnValue(mockDb as never);
  vi.mocked(getAiAgentById).mockResolvedValue(mockAgent);
  vi.mocked(getCategoryById).mockResolvedValue(mockCategory);
});

describe("AI Agents API", () => {
  it.each([
    ["POST", "", { name: "   ", slug: "valid-slug", categoryId: "cat-1" }, "name is required"],
    ["POST", "", { name: "Valid Name", slug: "   ", categoryId: "cat-1" }, "slug is required"],
    ["PATCH", "/agent-1", { name: "   " }, "name cannot be empty"],
    ["PATCH", "/agent-1", { slug: "   " }, "slug cannot be empty"],
    ["PATCH", "/agent-1", { name: 123 }, "name must be a string"],
    ["PATCH", "/agent-1", { slug: { foo: "bar" } }, "slug must be a string"],
    ["PATCH", "/agent-1", { description: ["a", "b"] }, "description must be a string or null"],
  ])("%s rejects invalid payload with %s", async (method, path, payload, error) => {
    const res =
      method === "POST"
        ? await POST(req(path, method, payload))
        : await PATCH(req(path, method, payload), ctx());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(error);
  });

  it("POST enforces trimmed slug uniqueness and creates with trimmed values", async () => {
    vi.mocked(getAiAgentBySlug).mockResolvedValueOnce(mockAgent);
    const dup = await POST(
      req("", "POST", { name: "New Agent", slug: "  test-agent  ", categoryId: "cat-1" }),
    );
    expect(dup.status).toBe(400);
    expect((await dup.json()).error).toBe("An agent with this slug already exists");
    expect(getAiAgentBySlug).toHaveBeenCalledWith(mockDb, "test-agent");

    vi.mocked(getAiAgentBySlug).mockResolvedValueOnce(null);
    vi.mocked(createAiAgent).mockResolvedValueOnce(mockAgent);
    const ok = await POST(
      req("", "POST", {
        name: "  New Agent  ",
        slug: "  new-agent  ",
        description: "  A description  ",
        categoryId: "cat-1",
      }),
    );
    expect(ok.status).toBe(201);
    expect(createAiAgent).toHaveBeenCalledWith(mockDb, {
      name: "New Agent",
      slug: "new-agent",
      description: "A description",
      categoryId: "cat-1",
    });
  });

  it("PATCH checks trimmed slug conflicts, skips unchanged slug, trims values, and allows null description", async () => {
    vi.mocked(getAiAgentBySlug).mockResolvedValueOnce({
      ...mockAgent,
      id: "agent-2",
      slug: "other-agent",
    });
    const conflict = await PATCH(req("/agent-1", "PATCH", { slug: "  other-agent  " }), ctx());
    expect(conflict.status).toBe(400);
    expect((await conflict.json()).error).toBe("An agent with this slug already exists");
    expect(getAiAgentBySlug).toHaveBeenCalledWith(mockDb, "other-agent");

    vi.mocked(getAiAgentBySlug).mockClear();
    vi.mocked(updateAiAgent).mockResolvedValue(mockAgent);
    expect((await PATCH(req("/agent-1", "PATCH", { slug: "  test-agent  " }), ctx())).status).toBe(
      200,
    );
    expect(getAiAgentBySlug).not.toHaveBeenCalled();

    vi.mocked(getAiAgentBySlug).mockResolvedValueOnce(null);
    const updated = await PATCH(
      req("/agent-1", "PATCH", {
        name: "  Updated Name  ",
        slug: "  updated-slug  ",
        description: "  Updated description  ",
      }),
      ctx(),
    );
    expect(updated.status).toBe(200);
    expect(updateAiAgent).toHaveBeenCalledWith(mockDb, "agent-1", {
      name: "Updated Name",
      slug: "updated-slug",
      description: "Updated description",
    });

    expect((await PATCH(req("/agent-1", "PATCH", { description: null }), ctx())).status).toBe(200);
    expect(updateAiAgent).toHaveBeenLastCalledWith(mockDb, "agent-1", { description: null });
  });

  it("DELETE returns 404 when missing, 409 when referenced, and 200 on success", async () => {
    vi.mocked(deleteAiAgent).mockResolvedValueOnce({ success: false });
    expect((await DELETE(req("/nonexistent", "DELETE"), ctx("nonexistent"))).status).toBe(404);

    vi.mocked(deleteAiAgent).mockResolvedValueOnce({ success: false, postCount: 3 });
    const conflict = await DELETE(req("/agent-1", "DELETE"), ctx());
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).error).toContain("3 post(s)");

    vi.mocked(deleteAiAgent).mockResolvedValueOnce({ success: true });
    const ok = await DELETE(req("/agent-1", "DELETE"), ctx());
    expect(ok.status).toBe(200);
    expect((await ok.json()).success).toBe(true);
  });
});
