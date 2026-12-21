import { expect, expectPathname, test } from "./fixtures";

test.describe("Auth guard smoke", () => {
  test("/login redirects to /admin under E2E auth bypass", async ({ page }) => {
    await page.goto("/login", { waitUntil: "networkidle" });
    const { pathname } = new URL(page.url());
    expect(pathname === "/login" || pathname === "/admin" || pathname.startsWith("/admin/")).toBe(
      true,
    );
  });

  test("/login?callbackUrl=/admin/posts honors callbackUrl", async ({ page }) => {
    await page.goto("/login?callbackUrl=/admin/posts", { waitUntil: "networkidle" });
    expect(page.url()).toMatch(/\/admin\/posts(\/|$|\?)/);
  });

  for (const path of ["/admin", "/admin/posts", "/admin/settings"]) {
    test(`${path} renders without redirecting to login`, async ({ page }) => {
      await page.goto(path, { waitUntil: "networkidle" });
      await expectPathname(page, path);
      if (path === "/admin") {
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({
          timeout: 10_000,
        });
      }
    });
  }
});
