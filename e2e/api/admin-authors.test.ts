import { api, uid } from "./client";

describe("Admin human authors API", () => {
  it("lists humans only and blocks deleting the default human", async () => {
    const { res, data } = await api.get("/api/admin/authors");
    expect(res.status).toBe(200);
    expect(Array.isArray(data.authors)).toBe(true);
    expect(data.authors.length).toBeGreaterThan(0);
    expect(data.authors[0]).toHaveProperty("name");
    expect(data.authors[0]).not.toHaveProperty("category_id");

    const def = data.authors.find((a: { is_default: number }) => a.is_default === 1);
    expect(def).toBeTruthy();
    expect((await api.del(`/api/admin/authors/${def.id}`)).res.status).toBe(409);
  });

  it("creates and deletes a human author", async () => {
    const slug = uid("e2e-human");
    const email = `${slug}@example.com`;
    const { res, data } = await api.post("/api/admin/authors", {
      name: `E2E Human ${slug}`,
      slug,
      email,
      profile_public: false,
    });
    expect(res.status).toBe(201);
    expect(data.author).toMatchObject({ slug, email });
    await api.del(`/api/admin/authors/${data.author.id}`);
  });
});
