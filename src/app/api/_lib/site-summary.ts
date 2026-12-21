import { getDb } from "@/lib/db";
import { listPosts, listCategories, getSiteSettings, getDefaultHuman } from "@/data/public-content";
import { SITE_URL, postPath } from "@/lib/seo";

export async function buildSiteSummaryMarkdown(): Promise<string> {
  const db = getDb();
  const [{ posts }, categories, settings, defaultHuman] = await Promise.all([
    listPosts(db, { status: "published", pageSize: 30 }),
    listCategories(db),
    getSiteSettings(db),
    getDefaultHuman(db),
  ]);

  return [
    `# ${defaultHuman?.name || settings.siteName}`,
    "",
    settings.siteDescription ? `> ${settings.siteDescription}` : "",
    "",
    `This site is a personal blog at ${SITE_URL}.`,
    "",
    "## Categories",
    "",
    ...categories.map((cat) => `- [${cat.name}](${SITE_URL}/category/${cat.slug})`),
    "",
    "## Recent Posts",
    "",
    ...posts
      .slice(0, 30)
      .map((post) => `- [${post.title}](${SITE_URL}${postPath(post.slug, post.published_at)})`),
    "",
    "## Feeds",
    "",
    `- RSS: ${SITE_URL}/feed.xml`,
    `- Sitemap: ${SITE_URL}/sitemap.xml`,
    "",
  ].join("\n");
}
