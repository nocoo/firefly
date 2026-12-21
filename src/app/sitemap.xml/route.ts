import { connection } from "next/server";
import { getDb } from "@/lib/db";
import {
  listSitemapPosts,
  listMonthlyArchives,
  listSitemapCategories,
  listTags,
} from "@/data/public-content";
import { SITE_URL, postPath } from "@/lib/seo";
import { escapeXml } from "@/lib/xml";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";

type Entry = {
  url: string;
  lastmod?: string;
  freq: string;
  priority: string;
  image?: { url: string; title: string };
};

const isoDate = (ts: number) => new Date(ts * 1000).toISOString().split("T")[0];

export async function GET() {
  await connection();
  const db = getDb();
  const [{ posts }, categories, tags, archives] = await Promise.all([
    listSitemapPosts(db),
    listSitemapCategories(db),
    listTags(db),
    listMonthlyArchives(db),
  ]);

  const maxUpdated = posts.reduce((max, p) => Math.max(max, p.updated_at), 0);
  const entries: Entry[] = [
    {
      url: SITE_URL,
      lastmod: maxUpdated > 0 ? isoDate(maxUpdated) : new Date().toISOString().split("T")[0],
      freq: "daily",
      priority: "1.0",
    },
    ...posts.map((p) => ({
      url: `${SITE_URL}${postPath(p.slug, p.published_at)}`,
      lastmod: isoDate(p.updated_at),
      freq: "monthly",
      priority: "0.8",
      ...(p.featured_image && { image: { url: p.featured_image, title: p.title } }),
    })),
    ...categories.map((c) => ({
      url: `${SITE_URL}/category/${c.slug}`,
      freq: "weekly",
      priority: "0.6",
    })),
    ...tags
      .filter((t) => t.post_count >= 3)
      .map((t) => ({ url: `${SITE_URL}/tag/${t.slug}`, freq: "weekly", priority: "0.5" })),
    ...archives.map((a) => ({
      url: `${SITE_URL}/archive/${a.year}-${String(a.month).padStart(2, "0")}`,
      freq: "monthly",
      priority: "0.4",
    })),
  ];

  const urls = entries.map((e) =>
    [
      "  <url>",
      `    <loc>${escapeXml(e.url)}</loc>`,
      e.lastmod && `    <lastmod>${e.lastmod}</lastmod>`,
      `    <changefreq>${e.freq}</changefreq>`,
      `    <priority>${e.priority}</priority>`,
      e.image &&
        `    <image:image>\n      <image:loc>${escapeXml(e.image.url)}</image:loc>\n      <image:title>${escapeXml(e.image.title)}</image:title>\n    </image:image>`,
      "  </url>",
    ]
      .filter(Boolean)
      .join("\n"),
  );

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urls,
    "</urlset>",
  ].join("\n");

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": PUBLIC_CONTENT_CACHE_CONTROL,
    },
  });
}
