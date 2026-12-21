import { api, uid, withPost } from "./client";

describe.concurrent("Posts API", () => {
  it("GET /api/posts lists published posts with pagination and search, and 404s unknown slug", async () => {
    const [all, paged, empty, missing] = await Promise.all([
      api.get("/api/posts"),
      api.get("/api/posts?page=1&page_size=5"),
      api.get("/api/posts?q=nonexistent-query-xyz"),
      api.get("/api/posts/this-slug-does-not-exist-xyz"),
    ]);
    expect(all.res.status).toBe(200);
    expect(all.data).toHaveProperty("total");
    expect(Array.isArray(all.data.posts)).toBe(true);
    expect(paged.res.status).toBe(200);
    expect(paged.data.posts.length).toBeLessThanOrEqual(5);
    expect(empty.res.status).toBe(200);
    expect(empty.data.posts).toEqual([]);
    expect(missing.res.status).toBe(404);
  });

  it("POST /api/posts creates a draft hidden from public listing and rejects missing title/slug", async () => {
    await withPost(
      { title: "E2E Test Post", content: "This is an E2E test post." },
      async (post, slug) => {
        expect(post).toMatchObject({ slug, status: "draft", ai_agent_id: null });
        expect(post.id).toBeDefined();
        expect(post.human_id).toBeTruthy();

        const list = await api.get("/api/posts");
        expect(list.data.posts.find((p: { slug: string }) => p.slug === slug)).toBeUndefined();
      },
    );

    for (const bad of [
      { slug: "no-title", content: "test" },
      { title: "No Slug", content: "test" },
    ]) {
      expect((await api.post("/api/posts", bad)).res.status).toBe(400);
    }
  });

  it("PUT and DELETE /api/posts/[slug] update, remove, and 404 unknown slugs", async () => {
    await withPost({ title: "Original Title" }, async (_post, slug) => {
      const upd = await api.put(`/api/posts/${slug}`, { title: "Updated Title" });
      expect(upd.res.status).toBe(200);
      expect(upd.data.title).toBe("Updated Title");
    });

    const delSlug = uid("e2e-delete-post");
    await api.post("/api/posts", {
      title: "To Delete",
      slug: delSlug,
      content: "bye",
      status: "draft",
    });
    const del = await api.del(`/api/posts/${delSlug}`);
    expect(del.res.status).toBe(200);
    expect(del.data.deleted).toBe(true);
    expect((await api.get(`/api/posts/${delSlug}`)).res.status).toBe(404);

    expect((await api.put("/api/posts/nonexistent-slug-xyz", { title: "Nope" })).res.status).toBe(
      404,
    );
    expect((await api.del("/api/posts/nonexistent-delete-xyz")).res.status).toBe(404);
  });
});
