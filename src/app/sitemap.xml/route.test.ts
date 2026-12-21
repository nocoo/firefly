import { describe, it, expect, vi, beforeEach } from "bun:test";

const { sitemapRows } = vi.hoisted(() => ({
  sitemapRows: [
    {
      id: "p1",
      title: "First Post",
      slug: "first-post",
      status: "published",
      featured_image: "https://cdn.example.com/img.jpg",
      published_at: 1700000000,
      updated_at: 1710000000,
      category_name: "General",
      category_slug: "general",
    },
    {
      id: "p2",
      title: "Second Post",
      slug: "second-post",
      status: "published",
      featured_image: null,
      published_at: 1700100000,
      updated_at: 1700100000,
      category_name: null,
      category_slug: null,
    },
  ],
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/seo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seo")>()),
  SITE_URL: "http://localhost:3000",
}));
vi.mock("@/data/public-content", () => ({
  listSitemapPosts: vi.fn().mockResolvedValue({ posts: sitemapRows }),
  listSitemapCategories: vi.fn().mockResolvedValue([{ slug: "general" }, { slug: "reading" }]),
  listMonthlyArchives: vi.fn().mockResolvedValue([{ year: 2023, month: 11, count: 2 }]),
  listTags: vi.fn().mockResolvedValue([
    { id: "t1", name: "JavaScript", slug: "javascript", post_count: 5 },
    { id: "t2", name: "CSS", slug: "css", post_count: 2 },
    { id: "t3", name: "React", slug: "react", post_count: 10 },
  ]),
}));

import { GET } from "./route";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";

describe("GET /sitemap.xml", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns valid sitemap XML with headers, entries, images, and filters", async () => {
    const res = await GET();
    const xml = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/xml; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe(PUBLIC_CONTENT_CACHE_CONTROL);

    for (const f of [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
      "</urlset>",
      "<loc>http://localhost:3000</loc>",
      "<priority>1.0</priority>",
      "<changefreq>daily</changefreq>",
      "<loc>http://localhost:3000/2023/11/first-post</loc>",
      "<loc>http://localhost:3000/2023/11/second-post</loc>",
      "<image:image>",
      "<image:loc>https://cdn.example.com/img.jpg</image:loc>",
      "<image:title>First Post</image:title>",
      "<loc>http://localhost:3000/category/general</loc>",
      "<loc>http://localhost:3000/category/reading</loc>",
      "<loc>http://localhost:3000/tag/javascript</loc>",
      "<loc>http://localhost:3000/tag/react</loc>",
      "<loc>http://localhost:3000/archive/2023-11</loc>",
    ]) {
      expect(xml).toContain(f);
    }
    expect(xml.match(/<priority>0\.8<\/priority>/g)?.length).toBe(2);
    expect(xml).not.toContain("/category/empty");
    expect(xml).not.toContain("/tag/css");
  });
});
