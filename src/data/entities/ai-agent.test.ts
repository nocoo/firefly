import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { AiAgent, AiAgentWithCategory } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import {
  createAiAgent,
  deleteAiAgent,
  getAiAgentById,
  getAiAgentBySlug,
  listAiAgents,
  updateAiAgent,
  updateAvatarVersion,
} from "./ai-agent";

const sampleAgent: AiAgent = {
  id: "agent-1",
  name: "Claude Daily",
  slug: "claude-daily",
  description: "Daily journal",
  category_id: "cat-1",
  avatar_version: null,
  created_at: 100,
  updated_at: 100,
};

const sampleWithCat: AiAgentWithCategory = {
  ...sampleAgent,
  category_name: "AI Journal",
  category_slug: "ai-journal",
  post_count: 0,
};

describe("ai-agent entity", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("creates agent, defaults optional description to null, and throws if missing post-insert", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sampleAgent).mockResolvedValueOnce(null);

    const created = await createAiAgent(db, {
      name: "Claude Daily",
      slug: "claude-daily",
      categoryId: "cat-1",
    });
    expect(created).toEqual(sampleAgent);
    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("INSERT INTO ai_agents");
    expect(params).toHaveLength(7);
    expect(params?.[3]).toBeNull();

    await expect(
      createAiAgent(db, { name: "Ghost", slug: "ghost", description: "x", categoryId: "cat-1" }),
    ).rejects.toThrow(/Failed to retrieve ai_agent/);
  });

  it.each([
    ["getAiAgentById", getAiAgentById, "id = ?", "agent-1"],
    ["getAiAgentBySlug", getAiAgentBySlug, "slug = ?", "claude-daily"],
  ] as const)("%s queries by %s and handles null", async (_name, fn, clause, arg) => {
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sampleAgent).mockResolvedValueOnce(null);
    expect(await fn(db, arg)).toEqual(sampleAgent);
    expect(vi.mocked(db.firstOrNull).mock.calls[0][0]).toContain(clause);
    expect(await fn(db, "nope")).toBeNull();
  });

  it("lists agents joined with categories", async () => {
    vi.mocked(db.query).mockResolvedValue({
      results: [sampleWithCat],
      meta: { changes: 0, duration: 1 },
    });
    const list = await listAiAgents(db);
    expect(list).toEqual([sampleWithCat]);
    expect(vi.mocked(db.query).mock.calls[0][0]).toContain("JOIN categories");
  });

  it("updates mapped fields and short-circuits on empty input", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleAgent);

    await updateAiAgent(db, "agent-1", { name: "New", slug: "new", description: null });
    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("name = ?, slug = ?, description = ?, updated_at = ?");
    expect(params?.slice(0, 3)).toEqual(["New", "new", null]);

    vi.mocked(db.execute).mockClear();
    expect(await updateAiAgent(db, "agent-1", {})).toEqual(sampleAgent);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it.each(["v1", null])("updateAvatarVersion sets %s", async (version) => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    await updateAvatarVersion(db, "agent-1", version);
    expect(vi.mocked(db.execute).mock.calls[0][1]?.[0]).toBe(version);
  });

  it.each([
    ["blocks when posts exist", { count: 3 }, 0, { success: false, postCount: 3 }],
    ["deletes when 0 posts", { count: 0 }, 1, { success: true }],
    ["handles null count", null, 1, { success: true }],
    ["returns false when 0 rows deleted", { count: 0 }, 0, { success: false }],
  ])("deleteAiAgent %s", async (_label, countRow, changes, expected) => {
    vi.mocked(db.firstOrNull).mockResolvedValue(countRow);
    vi.mocked(db.execute).mockResolvedValue({ changes, duration: 1 });
    expect(await deleteAiAgent(db, "agent-1")).toEqual(expected);
  });
});
