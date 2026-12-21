import { api, uid } from "./client";

describe.concurrent("Categories API", () => {
  it("lists categories, creates+fetches by slug, and 404s unknown slug", async () => {
    const [list, missing] = await Promise.all([
      api.get("/api/categories"),
      api.get("/api/categories/nonexistent-category-xyz"),
    ]);
    expect(list.res.status).toBe(200);
    expect(Array.isArray(list.data)).toBe(true);
    expect(missing.res.status).toBe(404);

    const slug = uid("e2e-cat");
    expect((await api.post("/api/categories", { name: "E2E Category", slug })).res.status).toBe(
      201,
    );
    try {
      const got = await api.get(`/api/categories/${slug}`);
      expect(got.res.status).toBe(200);
      expect(got.data).toMatchObject({ slug, name: "E2E Category" });
    } finally {
      await api.del(`/api/categories/${slug}`);
    }
  });

  it.each([{ ids: [] }, { ids: "not-an-array" }])(
    "PUT /api/categories/reorder returns 400 for %o",
    async (body) => {
      expect((await api.put("/api/categories/reorder", body)).res.status).toBe(400);
    },
  );

  it("PUT /api/categories/reorder succeeds with valid category ids", async () => {
    let categories = (await api.get("/api/categories")).data;
    const created: string[] = [];
    try {
      if (categories.length < 2) {
        for (const i of [1, 2]) {
          const slug = uid(`e2e-reorder-${i}`);
          await api.post("/api/categories", { name: `Reorder Test ${i}`, slug });
          created.push(slug);
        }
        categories = (await api.get("/api/categories")).data;
      }
      const { res, data } = await api.put("/api/categories/reorder", {
        ids: categories.map((c: { id: string }) => c.id),
      });
      expect(res.status).toBe(200);
      expect(data.ok).toBe(true);
    } finally {
      await Promise.all(created.map((s) => api.del(`/api/categories/${s}`)));
    }
  });
});
