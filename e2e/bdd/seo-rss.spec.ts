import { expect, readJsonLd, seedPostIdempotent, test } from "./fixtures";

function testImageUrl(envR2 = process.env.R2_PUBLIC_URL): string {
  const fallback = "https://assets.example.com/wp-content/uploads/test-e2e.jpg";
  if (!envR2) return fallback;
  try {
    const base = envR2.includes("__e2e-r2") ? envR2.replace(/\/$/, "") : new URL(envR2).origin;
    return `${base}/wp-content/uploads/test-e2e.jpg`;
  } catch {
    return fallback;
  }
}

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:27028";
const SLUG = `e2e-seo-rss-img-${Date.now()}`;
const NOW_EPOCH = Math.floor(Date.now() / 1000);
const d = new Date(NOW_EPOCH * 1000);
const POST_URL = `/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${SLUG}`;

test.describe("SEO, RSS & image optimization smoke", () => {
  test.beforeAll(() =>
    seedPostIdempotent(BASE, {
      title: "E2E SEO/RSS Image Optimization",
      slug: SLUG,
      content: `# Image Optimization Test\n\n![test photo](${testImageUrl()})`,
      status: "published",
      published_at: NOW_EPOCH,
    }),
  );

  test("Home page exposes enriched title/description, RSS link, aligned URLs, and Person graph", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const title = await page.title();
    for (const term of ["李征", "软件工程", "AI"]) expect(title).toContain(term);

    const desc = await page.locator('meta[name="description"]').getAttribute("content");
    expect(desc?.length ?? 0).toBeGreaterThanOrEqual(60);
    expect(desc?.length ?? 0).toBeLessThanOrEqual(110);

    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /.+/);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
    await expect(page.locator('link[rel="alternate"][type="application/rss+xml"]')).toHaveAttribute(
      "href",
      /\/feed\.xml$/,
    );

    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(canonical).toBeTruthy();
    expect(await page.locator('meta[property="og:url"]').getAttribute("content")).toBe(canonical);

    const parsed = await readJsonLd(page);
    const website = parsed.find((x) => x["@type"] === "WebSite") as any;
    const collection = parsed.find((x) => x["@type"] === "CollectionPage") as any;
    expect(website?.url).toBe(canonical);
    expect(collection?.url).toBe(canonical);
    expect(website?.author?.["@id"]).toBe("https://lizheng.me/#person");
    expect(website?.author?.sameAs).toContain("https://his.fm/");
  });

  test("/login and /admin emit X-Robots-Tag and meta robots noindex, nofollow", async ({
    page,
  }) => {
    for (const path of ["/login", "/admin"]) {
      const res = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(res?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        "noindex, nofollow",
      );
    }
  });

  test("/sitemap.xml, /robots.txt, and /feed.xml return expected content", async ({ page }) => {
    const sitemap = await page.goto("/sitemap.xml");
    expect(sitemap?.status()).toBe(200);
    expect(sitemap?.headers()["content-type"] ?? "").toMatch(/xml/);

    const robots = await page.goto("/robots.txt");
    expect(robots?.status()).toBe(200);
    expect((await page.textContent("body"))?.toLowerCase()).toContain("user-agent");

    const feed = await page.goto("/feed.xml");
    expect(feed?.status()).toBe(200);
    expect(feed?.headers()["content-type"] ?? "").toMatch(/xml|rss/);
    const body = await feed!.text();
    expect(body).toMatch(/<rss|<feed|<channel/);
    expect(body).toMatch(/<item>[\s\S]*<title>[\s\S]*<\/title>[\s\S]*<\/item>/);
    expect(body).not.toContain("/_next/image");
    expect(body).not.toMatch(/srcset=/);
  });

  test("Published post inline image uses /_next/image and srcset", async ({ page }) => {
    await page.goto(POST_URL, { waitUntil: "networkidle" });
    const img = page.locator(".blog-content img").first();
    await expect(img).toBeVisible({ timeout: 10_000 });
    await expect(img).toHaveAttribute("srcset", /\d+w/);
    await expect(img).toHaveAttribute("src", /\/_next\/image/);
  });
});
