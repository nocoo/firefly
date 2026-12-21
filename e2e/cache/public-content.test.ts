import { beforeAll, describe, expect, it } from "bun:test";
import { BASE, api, uid } from "../api/client";

const WORKER = "http://localhost:8787";
const RUN_ID = process.env.E2E_RUN_ID;
const H = { "x-forwarded-proto": "https", "User-Agent": "Uptime-Kuma/2.0" };

const get = (p: string, h: Record<string, string> = {}) => api.get(p, { headers: { ...H, ...h } });
const getText = async (p: string) => (await get(p)).res.text();
const post = (p: string, body: unknown, h: Record<string, string> = {}) =>
  api.post(p, body, { headers: { ...H, ...h } });
const put = (p: string, body: unknown) => api.put(p, body, { headers: H });
const del = (p: string) => api.del(p, { headers: H });

async function sql(statement: string, params: unknown[] = []) {
  const res = await fetch(`${WORKER}/api/v1/${/^SELECT/.test(statement) ? "query" : "execute"}`, {
    method: "POST",
    headers: { Authorization: "Bearer test-secret", "Content-Type": "application/json" },
    body: JSON.stringify({ sql: statement, params }),
  });
  expect(res.status).toBe(200);
  return res.json();
}

beforeAll(async () => {
  expect(["http://localhost:17028", "http://localhost:27028"]).toContain(BASE);
  expect(process.env.WORKER_URL).toBe(WORKER);
  expect(RUN_ID).toBeTruthy();
  expect((await sql("SELECT run_id FROM _test_marker")).results).toEqual([{ run_id: RUN_ID }]);
});

describe("real Next.js public cache", () => {
  it("refreshes configured WeChat images and hides cleared sidebar content", async () => {
    const { data: orig } = await get("/api/settings");
    await get("/");
    try {
      const set = await put("/api/settings", {
        wechat_name: "Cache WeChat account",
        wechat_qr_image_url: "/cache-qr.png",
        wechat_avatar_url: "/cache-avatar.png",
      });
      expect(set.res.status).toBe(200);
      const html = await getText("/");
      expect(html).toContain('aria-label="微信公众号 Cache WeChat account"');
      expect(html).toContain('src="/cache-qr.png"');
      expect(html).toContain('src="/cache-avatar.png"');

      expect((await put("/api/settings", { wechat_name: "" })).res.status).toBe(200);
      expect(await getText("/")).not.toContain('class="journal-wechat"');
    } finally {
      const restore = await put("/api/settings", {
        wechat_name: orig.wechatName,
        wechat_qr_image_url: orig.wechatQrImageUrl,
        wechat_avatar_url: orig.wechatAvatarUrl,
      });
      expect(restore.res.status).toBe(200);
    }
  });

  it("reuses content across HTTP requests and refreshes REST/MCP edits and withdrawals", async () => {
    const slug = uid("cache");
    const cat = await post("/api/categories", { name: "Cache category", slug });
    expect(cat.res.status).toBe(201);
    const created = await post("/api/posts", {
      slug,
      title: "Cache original title",
      content: "Cache body",
      status: "published",
      categoryId: cat.data.id,
      featuredImage: "https://example.com/cache.jpg",
    });
    expect(created.res.status).toBe(201);
    const d = new Date(created.data.published_at * 1000).toISOString();
    const articlePath = `/${d.slice(0, 4)}/${d.slice(5, 7)}/${slug}`;
    const paths = [articlePath, `/api/md${articlePath}`, "/api/md", "/feed.xml", "/sitemap.xml"];
    const listPath = `/api/posts?category_id=${cat.data.id}`;
    let currentSlug = slug;

    try {
      expect((await get(`/api/posts/${slug}`)).data.title).toBe("Cache original title");
      expect((await get(listPath)).data.posts[0].title).toBe("Cache original title");
      for (const p of paths) expect(await getText(p)).toContain("Cache original title");

      await sql("UPDATE posts SET title = ? WHERE id = ?", ["Direct SQL title", created.data.id]);
      expect(
        (await sql("SELECT title FROM posts WHERE id = ?", [created.data.id])).results[0].title,
      ).toBe("Direct SQL title");
      for (let i = 0; i < 3; i++) {
        expect((await get(`/api/posts/${slug}`)).data.title).toBe("Cache original title");
        expect((await get(listPath)).data.posts[0].title).toBe("Cache original title");
      }
      for (const p of paths) expect(await getText(p)).toContain("Cache original title");

      expect((await put(`/api/posts/${slug}`, { title: "Updated through REST" })).res.status).toBe(
        200,
      );
      expect((await get(`/api/posts/${slug}`)).data.title).toBe("Updated through REST");
      for (const p of paths) {
        const r = await get(p);
        expect(r.res.status).toBe(200);
        expect(await r.res.text()).toContain("Updated through REST");
      }

      const { data: tok } = await post("/api/mcp/tokens", { client_name: "cache-e2e" });
      try {
        const mcp = await post(
          "/api/mcp",
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "update_post", arguments: { slug, title: "Updated through MCP" } },
          },
          {
            Authorization: `Bearer ${tok.access_token}`,
            Accept: "application/json, text/event-stream",
          },
        );
        expect(mcp.res.status).toBe(200);
        expect(mcp.data.result.isError).toBeUndefined();
        expect((await get(`/api/posts/${slug}`)).data.title).toBe("Updated through MCP");
      } finally {
        await del(`/api/mcp/tokens/${tok.id}`);
      }

      currentSlug = `${slug}-renamed`;
      expect((await put(`/api/posts/${slug}`, { slug: currentSlug })).res.status).toBe(200);
      expect((await get(`/api/posts/${slug}`)).res.status).toBe(404);
      expect((await get(`/api/posts/${currentSlug}`)).res.status).toBe(200);

      expect((await put(`/api/posts/${currentSlug}`, { status: "private" })).res.status).toBe(200);
      const renamedPath = articlePath.replace(slug, currentSlug);
      for (const p of [`/api/posts/${currentSlug}`, renamedPath, `/api/md${renamedPath}`]) {
        expect((await get(p)).res.status).toBe(404);
      }
      for (const p of ["/feed.xml", "/sitemap.xml", "/api/md"]) {
        expect(await getText(p)).not.toContain(currentSlug);
      }

      expect((await put(`/api/posts/${currentSlug}`, { status: "published" })).res.status).toBe(
        200,
      );
      expect((await get(`/api/posts/${currentSlug}`)).res.status).toBe(200);
    } finally {
      await del(`/api/posts/${currentSlug}`);
      await del(`/api/categories/${cat.data.slug}`);
    }
    expect((await get(`/api/posts/${currentSlug}`)).res.status).toBe(404);
  });

  it("invalidates taxonomy, comments and settings in rendered content", async () => {
    const slug = uid("cache-comments");
    const { data: settings } = await get("/api/settings");
    const { data: cat } = await post("/api/categories", { name: "Original category", slug });
    const { data: p } = await post("/api/posts", {
      title: "Comments cache",
      slug,
      content: "Body",
      status: "published",
      categoryId: cat.id,
      commentEnabled: 1,
    });
    const d = new Date(p.published_at * 1000).toISOString();
    const path = `/${d.slice(0, 4)}/${d.slice(5, 7)}/${slug}`;
    try {
      expect(await getText(path)).toContain("Original category");
      expect(
        (await put(`/api/categories/${cat.slug}`, { name: "Updated cache category" })).res.status,
      ).toBe(200);
      expect(await getText(path)).toContain("Updated cache category");

      await put("/api/settings", {
        commentsEnabled: true,
        siteDescription: "Cache description updated",
      });
      expect(await getText("/api/md")).toContain("Cache description updated");

      const c = await post("/api/comments", { post_id: p.id, content: "Fresh cache comment" });
      expect(c.res.status).toBe(201);
      const html = await getText(path);
      expect(html).toContain("Fresh cache comment");
      expect(html).not.toContain("e2e@test.local");

      expect((await del(`/api/admin/comments/${c.data.id}`)).res.status).toBe(200);
      expect(await getText(path)).not.toContain("Fresh cache comment");
    } finally {
      await put("/api/settings", {
        commentsEnabled: settings.commentsEnabled,
        siteDescription: settings.siteDescription,
      });
      await del(`/api/posts/${slug}`);
      await del(`/api/categories/${cat.slug}`);
    }
  });

  it("does not write analytics for Kuma, HEAD or explicit prefetch traffic", async () => {
    const count = async () => (await sql("SELECT COUNT(*) AS n FROM page_views")).results[0].n;
    const before = await count();
    const ua = { "User-Agent": "Mozilla/5.0 cache-test" };
    expect((await get("/")).res.status).toBe(200);
    expect((await api.head("/", { headers: { ...H, ...ua } })).res.status).toBe(200);
    expect((await get("/", { ...ua, Purpose: "prefetch" })).res.status).toBe(200);
    expect((await get("/", { ...ua, "next-router-prefetch": "1" })).res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(await count()).toBe(before);
  });
});
