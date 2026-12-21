import { api, uid, withPost } from "./client";

describe.concurrent("POST /api/posts/[slug]/excerpt", () => {
  it("returns 200 with excerpt or 400 when AI is not configured", async () => {
    await withPost(
      { title: "Excerpt Test Post", content: "Some content for testing AI excerpt generation." },
      async (_post, slug) => {
        const { res, data } = await api.post(`/api/posts/${slug}/excerpt`);
        if (res.status === 200) {
          expect(typeof data.excerpt).toBe("string");
          expect(data.excerpt.length).toBeGreaterThan(0);
        } else {
          expect(res.status).toBe(400);
          expect(data.error).toMatch(/AI provider not configured/i);
        }
      },
    );
  });

  it("returns 404 for non-existent slug", async () => {
    expect((await api.post(`/api/posts/${uid("non-existent-slug")}/excerpt`)).res.status).toBe(404);
  });
});
