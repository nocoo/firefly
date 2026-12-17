/**
 * L4 Smoke: Public blog reading — home page, post detail, archive, 404, and SEO/JSON-LD.
 */
import { test, expect, gotoFirstPost, seedPostIdempotent } from "./fixtures";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:27028";
const SLUG = `e2e-reading-smoke-${Date.now()}`;
const NOW_EPOCH = Math.floor(Date.now() / 1000);

test.describe("Blog reading smoke", () => {
  test.beforeAll(async () => {
    await seedPostIdempotent(BASE, {
      title: "E2E Reading Smoke Post",
      slug: SLUG,
      content: "# Reading Smoke\n\nPublic post body for L4 smoke verification.",
      status: "published",
      published_at: NOW_EPOCH,
    });
  });

  test("Home page renders non-empty title and post cards with links", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const title = await page.title();
    expect(title.length).toBeGreaterThan(0);

    const article = page.getByRole("article").first();
    await expect(article).toBeVisible();
    const href = await article.getByRole("link").first().getAttribute("href");
    expect(href).toMatch(/\/\d{4}\/\d{2}\//);
    await expect(article.locator("time")).toBeVisible();
  });

  test("Clicking a post card navigates to post detail with title, date, and body", async ({
    page,
  }) => {
    const url = await gotoFirstPost(page);
    expect(url).toMatch(/\/\d{4}\/\d{2}\//);

    const h1 = page.getByRole("heading", { level: 1 }).first();
    await expect(h1).toBeVisible();
    expect(((await h1.textContent()) ?? "").trim().length).toBeGreaterThan(0);

    const time = page.locator("time").first();
    await expect(time).toBeVisible();
    expect(await time.getAttribute("datetime")).toMatch(/\d{4}-\d{2}-\d{2}/);
    await expect(page.locator(".article-body, article").first()).toBeVisible();
  });

  test("Post detail embeds BlogPosting/Article and BreadcrumbList JSON-LD and article meta", async ({
    page,
  }) => {
    const url = await gotoFirstPost(page);
    expect(url).toMatch(/\/\d{4}\/\d{2}\//);
    await expect(page).toHaveTitle(/.+/);

    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /.+/);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/\d{4}\/\d{2}\//);

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const parsed = blocks
      .map((b) => {
        try {
          return JSON.parse(b) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .filter((d): d is Record<string, unknown> => d !== null);
    const blogPosting = parsed.find(
      (d) => d["@type"] === "BlogPosting" || d["@type"] === "Article",
    ) as { author?: { "@id"?: string }; publisher?: { "@id"?: string } } | undefined;
    const breadcrumb = parsed.find((d) => d["@type"] === "BreadcrumbList") as
      | { itemListElement?: Array<{ item?: string }> }
      | undefined;

    expect(blogPosting).toBeDefined();
    expect(blogPosting?.author?.["@id"]).toBe("https://lizheng.me/#person");
    expect(blogPosting?.publisher?.["@id"]).toBe("https://lizheng.me/#person");
    expect(breadcrumb).toBeDefined();
    expect(breadcrumb?.itemListElement?.[0]?.item).not.toMatch(/\/$/);
  });

  test("Archive year page renders year heading and post count", async ({ page }) => {
    const year = new Date().getFullYear();
    await page.goto(`/archive/${year}`, { waitUntil: "networkidle" });
    const heading = page.locator("header h1").first();
    await expect(heading).toBeVisible();
    expect(await heading.textContent()).toContain(String(year));
    await expect(page.getByText(/篇文章/)).toBeVisible();
  });

  test("Non-existent post slug returns 404", async ({ page }) => {
    const response = await page.goto("/2099/01/non-existent-slug-12345", {
      waitUntil: "networkidle",
    });
    expect(response?.status()).toBe(404);
    await expect(page.locator(".journal-surfaces a")).toHaveText([
      "主页",
      "博客",
      "简历",
      "作品集",
    ]);
    await expect(page.locator(".journal-hexly-link")).toHaveCount(0);
  });

  test("Public header and footer align with shared chrome on desktop and mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator(".journal-surfaces a")).toHaveText([
      "主页",
      "博客",
      "简历",
      "作品集",
    ]);
    await expect(page.locator(".journal-surfaces a[aria-current='true']")).toHaveText("博客");
    await expect(page.locator(".journal-hexly-link")).toHaveCount(0);
    await expect(page.locator(".journal-footer-version")).toHaveCount(0);
    await expect(page.locator(".footer-copyright-full")).toContainText(
      "Zheng Li. All rights reserved.",
    );
    await expect(page.locator(".public-formats a")).toHaveText(["RSS", "Sitemap", "llms.txt"]);
    await expect(page.locator(".footer-curiosity")).toHaveText("BUILT WITH CURIOSITY.");
    await expect(page.locator('.journal-footer-bottom a[href="#main"]')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    const menuBtn = page.locator(".journal-menu-toggle");
    const drawer = page.locator("#mobile-nav-drawer");
    await expect(menuBtn).toBeVisible();
    await expect(drawer).toBeHidden();
    await menuBtn.click();
    await expect(menuBtn).toHaveAttribute("aria-expanded", "true");
    await expect(drawer).toBeVisible();
    await expect(drawer.locator(".journal-view-links a")).toHaveText(["文章", "归档", "搜索"]);
    await expect(drawer.locator(".journal-surfaces a")).toHaveText([
      "主页",
      "博客",
      "简历",
      "作品集",
    ]);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(page.locator(".footer-copyright-short")).toBeVisible();
    await expect(page.locator(".footer-curiosity")).toBeVisible();
  });
});
