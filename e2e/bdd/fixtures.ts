import { test as base, expect, type Page } from "@playwright/test";

export async function gotoFirstPost(page: Page): Promise<string | null> {
  await page.goto("/", { waitUntil: "networkidle" });
  const article = page.getByRole("article").first();
  if ((await article.count()) === 0) return null;
  const link = article.getByRole("link").first();
  if ((await link.count()) === 0) return null;
  await link.click();
  await page.waitForURL(/\/\d{4}\/\d{2}\//, { timeout: 10_000 });
  return page.url();
}

export async function expectPathname(page: Page, expected: string): Promise<void> {
  expect(new URL(page.url()).pathname).toBe(expected);
}

export async function readJsonLd(page: Page): Promise<Record<string, unknown>[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.flatMap((b) => {
    try {
      const parsed = JSON.parse(b);
      return parsed && typeof parsed === "object" ? [parsed as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
}

export interface SeedPostBody {
  title: string;
  slug: string;
  content: string;
  status: "published";
  published_at: number;
}

const BACKOFF_MS = [250, 500, 1000, 3000, 6000] as const;

export async function seedPostIdempotent(baseUrl: string, body: SeedPostBody): Promise<void> {
  const signal = AbortSignal.timeout(20_000);
  let lastDetail = "";
  for (let i = 0; i <= BACKOFF_MS.length; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/posts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
      if (res.ok) return;
      lastDetail = `${res.status} ${await res.text().catch(() => "")}`;
      if (res.status >= 400 && res.status < 500)
        throw new Error(`Failed to seed post: ${lastDetail}`);
    } catch (err) {
      if (signal.aborted || (err instanceof Error && err.message.startsWith("Failed to seed")))
        throw err;
      lastDetail = `throw: ${err instanceof Error ? err.message : String(err)}`;
    }
    const check = await fetch(`${baseUrl}/api/posts/${encodeURIComponent(body.slug)}`, {
      signal,
    }).catch(() => null);
    if (check?.ok) return;
    if (i < BACKOFF_MS.length) await new Promise((r) => setTimeout(r, BACKOFF_MS[i]));
  }
  throw new Error(`Failed to seed post after retries: ${lastDetail}`);
}

export { base as test, expect };
