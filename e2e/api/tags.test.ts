import { api, uid } from "./client";

describe.concurrent("Tags API", () => {
  it("lists tags, creates+fetches by slug, and 404s unknown slug", async () => {
    const [list, missing] = await Promise.all([
      api.get("/api/tags"),
      api.get("/api/tags/nonexistent-tag-xyz"),
    ]);
    expect(list.res.status).toBe(200);
    expect(Array.isArray(list.data)).toBe(true);
    expect(missing.res.status).toBe(404);

    const slug = uid("e2e-tag");
    expect((await api.post("/api/tags", { name: "E2E Tag", slug })).res.status).toBe(201);
    try {
      const got = await api.get(`/api/tags/${slug}`);
      expect(got.res.status).toBe(200);
      expect(got.data).toMatchObject({ slug, name: "E2E Tag" });
    } finally {
      await api.del(`/api/tags/${slug}`);
    }
  });
});
