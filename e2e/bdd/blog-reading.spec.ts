import { expect, gotoFirstPost, readJsonLd, seedPostIdempotent, test } from "./fixtures";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:27028";
const SLUG = `e2e-reading-smoke-${Date.now()}`;
const NOW_EPOCH = Math.floor(Date.now() / 1000);
const SURFACES = ["主页", "博客", "简历", "作品集"];

test.describe("Blog reading smoke", () => {
  test.beforeAll(() =>
    seedPostIdempotent(BASE, {
      title: "E2E Reading Smoke Post",
      slug: SLUG,
      content: "# Reading Smoke\n\nPublic post body for L4 smoke verification.",
      status: "published",
      published_at: NOW_EPOCH,
    }),
  );

  test("Home page renders non-empty title and post cards with links", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    expect((await page.title()).length).toBeGreaterThan(0);
    const article = page.getByRole("article").first();
    await expect(article).toBeVisible();
    expect(await article.getByRole("link").first().getAttribute("href")).toMatch(
      /\/\d{4}\/\d{2}\//,
    );
    await expect(article.locator("time")).toBeVisible();
  });

  test("Post card navigates to detail with title, date, body, meta, and JSON-LD", async ({
    page,
  }) => {
    expect(await gotoFirstPost(page)).toMatch(/\/\d{4}\/\d{2}\//);
    await expect(page).toHaveTitle(/.+/);

    const h1 = page.getByRole("heading", { level: 1 }).first();
    await expect(h1).toBeVisible();
    expect(((await h1.textContent()) ?? "").trim().length).toBeGreaterThan(0);

    const time = page.locator("time").first();
    await expect(time).toBeVisible();
    expect(await time.getAttribute("datetime")).toMatch(/\d{4}-\d{2}-\d{2}/);
    await expect(page.locator(".article-body, article").first()).toBeVisible();

    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /.+/);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/\d{4}\/\d{2}\//);

    const parsed = await readJsonLd(page);
    const postLd = parsed.find(
      (d) => d["@type"] === "BlogPosting" || d["@type"] === "Article",
    ) as any;
    const crumbs = parsed.find((d) => d["@type"] === "BreadcrumbList") as any;
    expect(postLd?.author?.["@id"]).toBe("https://lizheng.me/#person");
    expect(postLd?.publisher?.["@id"]).toBe("https://lizheng.me/#person");
    expect(crumbs).toBeDefined();
    expect(crumbs?.itemListElement?.[0]?.item).not.toMatch(/\/$/);
  });

  test("Archive year page renders year heading and post count", async ({ page }) => {
    const year = new Date().getFullYear();
    await page.goto(`/archive/${year}`, { waitUntil: "networkidle" });
    const h1 = page.locator("header h1").first();
    await expect(h1).toBeVisible();
    expect(await h1.textContent()).toContain(String(year));
    await expect(page.getByText(/篇文章/)).toBeVisible();
  });

  test("Non-existent post slug returns 404", async ({ page }) => {
    const res = await page.goto("/2099/01/non-existent-slug-12345", { waitUntil: "networkidle" });
    expect(res?.status()).toBe(404);
    await expect(page.locator(".journal-surfaces a")).toHaveText(SURFACES);
    await expect(page.locator(".journal-hexly-link")).toHaveCount(0);
  });

  test("Public header and footer align with shared chrome on desktop and mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator(".journal-surfaces a")).toHaveText(SURFACES);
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
    await expect(drawer.locator(".journal-surfaces a")).toHaveText(SURFACES);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(page.locator(".footer-copyright-short")).toBeVisible();
    await expect(page.locator(".footer-curiosity")).toBeVisible();
  });
});
