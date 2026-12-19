import { describe, it, expect, vi, beforeEach } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import {
  createAiAgent,
  getAiAgentById,
  getAiAgentBySlug,
  listAiAgents,
  updateAiAgent,
  updateAvatarVersion,
  deleteAiAgent,
  getAiAgentPostCount,
} from "./ai-agent";
import type { AiAgent, AiAgentWithCategory } from "@/models/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const now = Math.floor(Date.now() / 1000);

const sampleAgent: AiAgent = {
  id: "agent-1",
  name: "Claude Daily",
  slug: "claude-daily",
  description: "Daily journal by Claude",
  category_id: "cat-1",
  avatar_version: null,
  created_at: now,
  updated_at: now,
};

const sampleAgentWithCategory: AiAgentWithCategory = {
  ...sampleAgent,
  category_name: "AI Journal",
  category_slug: "ai-journal",
  post_count: 0,
};

// ---------------------------------------------------------------------------
// createAiAgent
// ---------------------------------------------------------------------------

describe("createAiAgent", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("creates agent and returns it", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 3 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleAgent);

    const result = await createAiAgent(db, {
      name: "Claude Daily",
      slug: "claude-daily",
      description: "Daily journal by Claude",
      categoryId: "cat-1",
    });

    expect(db.execute).toHaveBeenCalledOnce();
    const [sql] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("INSERT INTO ai_agents");
    expect(result.name).toBe("Claude Daily");
  });

  it("stores correct fields without auth columns", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 3 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleAgent);

    await createAiAgent(db, {
      name: "Test",
      slug: "test",
      categoryId: "cat-1",
    });

    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    // Should NOT contain api_key fields
    expect(sql).not.toContain("api_key");
    expect(sql).not.toContain("is_active");
    expect(sql).not.toContain("last_used_at");
    // params: [id, name, slug, description, category_id, now, now]
    expect(params).toHaveLength(7);
  });
  it("throws when agent cannot be retrieved after creation", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 3 });
    vi.mocked(db.firstOrNull).mockResolvedValue(null);

    await expect(
      createAiAgent(db, {
        name: "Ghost",
        slug: "ghost",
        description: "Vanishes",
        categoryId: "cat-1",
      }),
    ).rejects.toThrow("Failed to retrieve ai_agent");
  });
});

// ---------------------------------------------------------------------------
// getAiAgentById
// ---------------------------------------------------------------------------

describe("getAiAgentById", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("returns agent when found", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleAgent);
    const result = await getAiAgentById(db, "agent-1");

    const [sql, params] = vi.mocked(db.firstOrNull).mock.calls[0];
    expect(sql).toContain("id = ?");
    expect(params).toEqual(["agent-1"]);
    expect(result?.name).toBe("Claude Daily");
  });

  it("returns null when not found", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(null);
    expect(await getAiAgentById(db, "nope")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getAiAgentBySlug
// ---------------------------------------------------------------------------

describe("getAiAgentBySlug", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("returns agent when found", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleAgent);
    const result = await getAiAgentBySlug(db, "claude-daily");

    const [sql, params] = vi.mocked(db.firstOrNull).mock.calls[0];
    expect(sql).toContain("slug = ?");
    expect(params).toEqual(["claude-daily"]);
    expect(result?.name).toBe("Claude Daily");
  });
});

// ---------------------------------------------------------------------------
// listAiAgents
// ---------------------------------------------------------------------------

describe("listAiAgents", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("returns agents with category info", async () => {
    vi.mocked(db.query).mockResolvedValue({
      results: [sampleAgentWithCategory],
      meta: { changes: 0, duration: 1 },
    });

    const result = await listAiAgents(db);

    const [sql] = vi.mocked(db.query).mock.calls[0];
    expect(sql).toContain("JOIN categories");
    expect(sql).toContain("category_name");
    expect(result).toHaveLength(1);
    expect(result[0].category_name).toBe("AI Journal");
  });

  it("does not filter by is_active (no longer exists)", async () => {
    vi.mocked(db.query).mockResolvedValue({ results: [], meta: { changes: 0, duration: 1 } });

    await listAiAgents(db);

    const [sql] = vi.mocked(db.query).mock.calls[0];
    expect(sql).not.toContain("is_active");
  });
});

// ---------------------------------------------------------------------------
// updateAiAgent
// ---------------------------------------------------------------------------

describe("updateAiAgent", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("updates specified fields", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ ...sampleAgent, name: "Updated" });
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 2 });

    const result = await updateAiAgent(db, "agent-1", { name: "Updated" });

    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("UPDATE ai_agents SET");
    expect(params).toContain("Updated");
    expect(result?.name).toBe("Updated");
  });

  it("updates slug field when provided", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ ...sampleAgent, slug: "new-slug" });
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 2 });

    const result = await updateAiAgent(db, "agent-1", { slug: "new-slug" });

    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("slug = ?");
    expect(params).toContain("new-slug");
    expect(result?.slug).toBe("new-slug");
  });

  it("returns existing when no fields provided", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleAgent);
    const result = await updateAiAgent(db, "agent-1", {});
    expect(db.execute).not.toHaveBeenCalled();
    expect(result?.name).toBe("Claude Daily");
  });

  it("sets description to null when null is passed", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleAgent);
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 2 });

    await updateAiAgent(db, "agent-1", { description: null });

    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("description = ?");
    expect(params).toContain(null);
  });
});

// ---------------------------------------------------------------------------
// updateAvatarVersion
// ---------------------------------------------------------------------------

describe("updateAvatarVersion", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("updates avatar_version", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });

    await updateAvatarVersion(db, "agent-1", "v1");

    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("avatar_version = ?");
    expect(params![0]).toBe("v1");
  });

  it("clears avatar_version when null", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });

    await updateAvatarVersion(db, "agent-1", null);

    const params = vi.mocked(db.execute).mock.calls[0][1]!;
    expect(params[0]).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// deleteAiAgent
// ---------------------------------------------------------------------------

describe("deleteAiAgent", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("deletes and returns success when no posts reference agent", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ count: 0 });
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 2 });

    const result = await deleteAiAgent(db, "agent-1");

    expect(result.success).toBe(true);
    expect(result.postCount).toBeUndefined();

    // Should check post count first
    const [countSql, countParams] = vi.mocked(db.firstOrNull).mock.calls[0];
    expect(countSql).toContain("COUNT(*)");
    expect(countSql).toContain("ai_agent_id = ?");
    expect(countParams).toEqual(["agent-1"]);

    // Then delete
    const [deleteSql, deleteParams] = vi.mocked(db.execute).mock.calls[0];
    expect(deleteSql).toContain("DELETE FROM ai_agents");
    expect(deleteParams).toEqual(["agent-1"]);
  });

  it("blocks deletion when posts reference agent", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ count: 3 });

    const result = await deleteAiAgent(db, "agent-1");

    expect(result.success).toBe(false);
    expect(result.postCount).toBe(3);
    // Should NOT execute delete
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("returns success=false when agent not found (0 changes)", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ count: 0 });
    vi.mocked(db.execute).mockResolvedValue({ changes: 0, duration: 0 });

    const result = await deleteAiAgent(db, "nope");

    expect(result.success).toBe(false);
    expect(result.postCount).toBeUndefined();
  });
  it("handles null count result gracefully", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(null);
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });

    const result = await deleteAiAgent(db, "agent-1");

    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// getAiAgentPostCount
// ---------------------------------------------------------------------------

describe("getAiAgentPostCount", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("returns count of posts referencing agent", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ count: 5 });

    const result = await getAiAgentPostCount(db, "agent-1");

    expect(result).toBe(5);
    const [sql, params] = vi.mocked(db.firstOrNull).mock.calls[0];
    expect(sql).toContain("COUNT(*)");
    expect(sql).toContain("ai_agent_id = ?");
    expect(params).toEqual(["agent-1"]);
  });

  it("returns 0 when no posts reference agent", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue({ count: 0 });

    const result = await getAiAgentPostCount(db, "agent-1");

    expect(result).toBe(0);
  });

  it("returns 0 when query returns null", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(null);

    const result = await getAiAgentPostCount(db, "agent-1");

    expect(result).toBe(0);
  });
});
