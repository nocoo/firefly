import { describe, it, expect, vi, beforeEach } from "bun:test";

const { mockPosts } = vi.hoisted(() => {
  const base = {
    status: "published",
    category_id: null,
    ai_agent_id: null,
    featured_image: null,
    published_at: 1700000000,
    created_at: 1700000000,
    updated_at: 1700000000,
    category_name: null,
    category_slug: null,
    agent_name: null,
    agent_slug: null,
    agent_avatar_version: null,
  };
  return {
    mockPosts: [
      {
        ...base,
        id: "p1",
        title: "First Post",
        slug: "first-post",
        content: "# Hello",
        content_html: "<h1>Hello</h1>",
        excerpt: "Hello world",
        category_id: "cat-1",
        category_name: "General",
        category_slug: "general",
        ai_agent_id: "agent-1",
        agent_name: "Claude Daily",
        agent_slug: "claude-daily",
      },
      {
        ...base,
        id: "p2",
        title: 'Second Post with <Special> & "Chars"',
        slug: "second-post",
        content: "World",
        content_html: "<p>World</p>",
        excerpt: "World excerpt",
        featured_image: "/images/cover.jpg?width=1200&format=webp",
        published_at: 1700100000,
        created_at: 1700100000,
        updated_at: 1700100000,
      },
    ],
  };
});

vi.mock("@/lib/db", () => ({ getDb: () => ({}) as never }));
vi.mock("@/lib/seo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seo")>()),
  SITE_URL: "http://localhost:3000",
}));
vi.mock("@/data/public-content", () => ({
  getDefaultHuman: vi.fn().mockResolvedValue({ id: "human-1", name: "Test Author" }),
  getSiteSettings: vi.fn().mockResolvedValue({
    postsPerPage: 10,
    commentsEnabled: false,
    fontStyle: "pingfang",
    siteLogoVersion: null,
    siteName: "Test Blog",
    siteTagline: "A test blog",
    siteDescription: "A blog about testing",
    defaultHumanId: "human-1",
    authorEmail: "test@example.com",
    twitterHandle: "",
    socialLinks: [],
    updatedAt: 1700000000,
  }),
  listPosts: vi.fn().mockResolvedValue({ posts: mockPosts, total: 2 }),
}));
vi.mock("@/data/core/public-cache", () => ({
  readPublicContent: vi.fn((_key: unknown, load: () => unknown) => load()),
}));
vi.mock("@/models/markdown", () => ({ renderMarkdown: vi.fn((c: string) => `<p>${c}</p>`) }));
vi.mock("@/lib/ai-agent/author", () => ({
  getPostAuthor: vi.fn((post: { ai_agent_id: string | null; agent_name: string | null }) =>
    post.ai_agent_id && post.agent_name
      ? { type: "agent", name: post.agent_name, url: null, avatarUrl: null }
      : { type: "human", name: "Test Author", url: null, avatarUrl: null },
  ),
}));

import { GET } from "./route";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";

describe("GET /feed.xml", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns valid RSS 2.0 XML with headers, channel metadata, items, and escaping", async () => {
    const res = await GET();
    const xml = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/rss+xml; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe(PUBLIC_CONTENT_CACHE_CONTROL);

    for (const fragment of [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0"',
      "<channel>",
      "</channel>",
      "</rss>",
      "<title>Test Blog</title>",
      "<description>A blog about testing</description>",
      "<language>zh-CN</language>",
      "<managingEditor>test@example.com (Test Author)</managingEditor>",
      'atom:link href="http://localhost:3000/feed.xml" rel="self" type="application/rss+xml"',
      "<![CDATA[First Post]]>",
      "<![CDATA[Hello world]]>",
      "<content:encoded><![CDATA[<h1>Hello</h1>]]>",
      '<content:encoded><![CDATA[<p><img src="http://localhost:3000/images/cover.jpg?width=1200&amp;format=webp" alt="Second Post with &lt;Special&gt; &amp; &quot;Chars&quot;" style="max-width:100%;height:auto" /></p><p>World</p>]]>',
      "<![CDATA[General]]></category>",
      "<dc:creator><![CDATA[Claude Daily]]>",
      '<![CDATA[Second Post with <Special> & "Chars"]]>',
    ]) {
      expect(xml).toContain(fragment);
    }

    const start = xml.indexOf("second-post");
    const secondItem = xml.slice(start, xml.indexOf("</item>", start));
    expect(secondItem).toContain("<dc:creator><![CDATA[Test Author]]>");
    expect(secondItem).not.toContain("<category>");
  });
});
