import { api } from "./client";

describe("GET /api/search", () => {
  it.each(["/api/search", "/api/search?q="])("returns 400 for %s", async (path) => {
    const { res, data } = await api.get(path);
    expect(res.status).toBe(400);
    expect(data).toHaveProperty("error");
  });

  it("returns search shape, supports pagination, and returns empty for non-matches", async () => {
    const [valid, paged, none] = await Promise.all([
      api.get("/api/search?q=test"),
      api.get("/api/search?q=test&page=1&page_size=5"),
      api.get("/api/search?q=zzz_nonexistent_query_xyz_12345"),
    ]);
    expect(valid.res.status).toBe(200);
    expect(valid.data).toMatchObject({
      posts: expect.any(Array),
      snippets: expect.any(Object),
      total: expect.any(Number),
      page: expect.any(Number),
      pageSize: expect.any(Number),
    });
    expect(paged.res.status).toBe(200);
    expect(paged.data.posts.length).toBeLessThanOrEqual(5);
    expect(paged.data).toMatchObject({ page: 1, pageSize: 5 });
    expect(none.res.status).toBe(200);
    expect(none.data).toMatchObject({ posts: [], total: 0 });
  });
});
