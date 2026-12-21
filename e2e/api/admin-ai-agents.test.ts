import { api, uid } from "./client";

async function getFirstCategoryId(): Promise<string | null> {
  const { res, data } = await api.get("/api/categories");
  return res.ok ? (data.categories?.[0]?.id ?? null) : null;
}

async function createAgent(categoryId: string, tag: string) {
  const slug = uid(`e2e-agent-${tag}`);
  const { res, data } = await api.post("/api/admin/ai-agents", {
    name: `E2E Agent ${tag}`,
    slug,
    description: "Test agent for E2E",
    categoryId,
  });
  return res.ok ? { id: data.agent?.id as string, slug: data.agent?.slug as string, data } : null;
}

describe("Admin AI Agents API", () => {
  let categoryId: string | null = null;
  let sharedAgent: { id: string; slug: string } | null = null;

  beforeAll(async () => {
    categoryId = await getFirstCategoryId();
    if (categoryId) sharedAgent = await createAgent(categoryId, "shared");
  });

  afterAll(async () => {
    if (sharedAgent) await api.del(`/api/admin/ai-agents/${sharedAgent.id}`);
  });

  it("GET /api/admin/ai-agents returns agents list", async () => {
    const { res, data } = await api.get("/api/admin/ai-agents");
    expect(res.status).toBe(200);
    expect(Array.isArray(data.agents)).toBe(true);
  });

  it("POST /api/admin/ai-agents creates an agent and validates bad payloads", async () => {
    const badCat = await api.post("/api/admin/ai-agents", {
      name: "Bad Cat",
      slug: "invalid-category-agent",
      categoryId: "nonexistent-category-id",
    });
    expect(badCat.res.status).toBe(400);
    if (!categoryId) return;

    for (const payload of [
      { slug: "missing-name-agent", categoryId },
      { name: "Missing Slug Agent", categoryId },
    ]) {
      expect((await api.post("/api/admin/ai-agents", payload)).res.status).toBe(400);
    }

    const slug = uid("e2e-create-agent");
    const { res, data } = await api.post("/api/admin/ai-agents", {
      name: "E2E Create Test Agent",
      slug,
      description: "Created by E2E test",
      categoryId,
    });
    expect(res.status).toBe(201);
    expect(data.agent).toMatchObject({ name: "E2E Create Test Agent", slug });
    expect(data.prompt).toBeDefined();
    await api.del(`/api/admin/ai-agents/${data.agent.id}`);
  });

  it("GET, PATCH, prompt, and avatar endpoints work on an existing agent", async () => {
    if (!sharedAgent) return;
    const base = `/api/admin/ai-agents/${sharedAgent.id}`;

    const got = await api.get(base);
    expect(got.res.status).toBe(200);
    expect(got.data.agent.id).toBe(sharedAgent.id);

    const newName = `Updated Agent ${Date.now()}`;
    const renamed = await api.patch(base, { name: newName });
    expect(renamed.res.status).toBe(200);
    expect(renamed.data.agent.name).toBe(newName);

    const cleared = await api.patch(base, { description: null });
    expect(cleared.res.status).toBe(200);
    expect(cleared.data.agent.description).toBeNull();

    expect((await api.patch(base, { name: "   " })).res.status).toBe(400);

    const prompt = await api.get(`${base}/prompt`);
    expect(prompt.res.status).toBe(200);
    expect(typeof prompt.data.prompt).toBe("string");
    expect(prompt.data.prompt.length).toBeGreaterThan(0);

    expect((await api.post(`${base}/avatar`, new FormData())).res.status).toBe(400);
    expect((await api.del(`${base}/avatar`)).res.status).toBe(404);
  });

  it("DELETE /api/admin/ai-agents/[id] removes agent and returns 404 thereafter", async () => {
    if (!categoryId) return;
    const agent = await createAgent(categoryId, "delete");
    if (!agent) return;
    const { res, data } = await api.del(`/api/admin/ai-agents/${agent.id}`);
    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect((await api.get(`/api/admin/ai-agents/${agent.id}`)).res.status).toBe(404);
  });

  it.each([
    ["GET", "/api/admin/ai-agents/nonexistent-id-12345", undefined],
    ["PATCH", "/api/admin/ai-agents/nonexistent-id", { name: "Test" }],
    ["DELETE", "/api/admin/ai-agents/nonexistent-id", undefined],
    ["GET", "/api/admin/ai-agents/nonexistent-id/prompt", undefined],
    ["POST", "/api/admin/ai-agents/nonexistent-id/avatar", new FormData()],
  ] as const)("%s %s returns 404 for non-existent agent", async (method, path, body) => {
    const fn =
      method === "GET"
        ? () => api.get(path)
        : method === "PATCH"
          ? () => api.patch(path, body)
          : method === "DELETE"
            ? () => api.del(path)
            : () => api.post(path, body);
    expect((await fn()).res.status).toBe(404);
  });
});
