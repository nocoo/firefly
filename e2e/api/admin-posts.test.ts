import { api } from "./client";

describe.concurrent("GET /api/admin/posts", () => {
  it("lists posts and supports status, pagination, sort, and year filters", async () => {
    const all = await api.get("/api/admin/posts");
    expect(all.res.status).toBe(200);
    expect(all.data).toHaveProperty("total");
    expect(Array.isArray(all.data.posts)).toBe(true);

    const drafts = await api.get("/api/admin/posts?status=draft");
    expect(drafts.res.status).toBe(200);
    for (const p of drafts.data.posts) expect(p.status).toBe("draft");

    const paged = await api.get("/api/admin/posts?page=1&pageSize=5");
    expect(paged.res.status).toBe(200);
    expect(paged.data.posts.length).toBeLessThanOrEqual(5);

    const sorted = await api.get("/api/admin/posts?sort_by=created_at&sort_order=desc");
    expect(sorted.res.status).toBe(200);
    expect(sorted.data).toHaveProperty("posts");

    const yearly = await api.get(`/api/admin/posts?year=${new Date().getFullYear()}`);
    expect(yearly.res.status).toBe(200);
    expect(yearly.data).toHaveProperty("posts");
  });
});

describe.concurrent("PATCH /api/admin/posts/batch", () => {
  it.each([
    { ids: [], updates: { status: "archived" } },
    { ids: "not-an-array", updates: { status: "archived" } },
    { ids: ["some-id"] },
    { ids: ["some-id"], updates: { status: "invalid-status" } },
    { ids: ["some-id"], updates: { unknownField: "value" } },
  ])("returns 400 for invalid batch payload %o", async (body) => {
    expect((await api.patch("/api/admin/posts/batch", body)).res.status).toBe(400);
  });

  it("updates posts with valid status (0 changed for non-existent IDs)", async () => {
    const { res, data } = await api.patch("/api/admin/posts/batch", {
      ids: ["nonexistent-id-1", "nonexistent-id-2"],
      updates: { status: "archived" },
    });
    expect(res.status).toBe(200);
    expect(data.changed).toBe(0);
  });
});

describe.concurrent("GET /api/admin/search", () => {
  it("handles empty, valid, and non-matching queries", async () => {
    const empty = await api.get("/api/admin/search?q=");
    expect(empty.res.status).toBe(200);
    expect(empty.data).toMatchObject({ posts: [], total: 0 });

    const valid = await api.get("/api/admin/search?q=test");
    expect(valid.res.status).toBe(200);
    expect(valid.data).toHaveProperty("total");
    expect(Array.isArray(valid.data.posts)).toBe(true);

    const none = await api.get("/api/admin/search?q=xyznonexistentquery123");
    expect(none.res.status).toBe(200);
    expect(none.data.posts).toEqual([]);
  });
});
