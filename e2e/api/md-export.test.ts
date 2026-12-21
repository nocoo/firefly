import { api, withPost } from "./client";

describe.concurrent("MD Export API", () => {
  it("GET /api/md returns markdown index with token header and sections", async () => {
    const { res } = await api.get("/api/md");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/markdown");
    expect(Number(res.headers.get("x-markdown-tokens"))).toBeGreaterThan(0);

    const body = await res.text();
    expect(body).toMatch(/^#\s/);
    for (const section of ["## Categories", "## Recent Posts", "## Feeds"]) {
      expect(body).toContain(section);
    }
  });

  it("GET /api/md/[year]/[month]/[slug] renders published post and 404s mismatches", async () => {
    await withPost(
      {
        title: "E2E MD Export Test",
        content: "This is the content for MD export test.",
        excerpt: "Test excerpt",
        status: "published",
      },
      async (post, slug) => {
        const d = new Date(post.published_at * 1000).toISOString();
        const year = d.slice(0, 4);
        const month = d.slice(5, 7);

        const { res } = await api.get(`/api/md/${year}/${month}/${slug}`);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain("text/markdown");
        expect(res.headers.get("x-markdown-tokens")).toBeTruthy();

        const body = await res.text();
        expect(body).toContain("# E2E MD Export Test");
        expect(body).toContain("> Test excerpt");
        expect(body).toContain("This is the content for MD export test");

        const wrongYear = String(Number(year) - 1);
        const wrongMonth = month === "01" ? "12" : "01";
        for (const bad of [
          `/api/md/${year}/${month}/nonexistent-post-xyz`,
          `/api/md/${wrongYear}/${month}/${slug}`,
          `/api/md/${year}/${wrongMonth}/${slug}`,
        ]) {
          expect((await api.get(bad)).res.status).toBe(404);
        }
      },
    );
  });
});
