import { describe, it, expect, vi, beforeEach } from "bun:test";

vi.mock("next/server", () => {
  const mockHeaders = () => {
    const map = new Map<string, string>();
    return {
      set: (k: string, v: string) => map.set(k.toLowerCase(), v),
      get: (k: string) => map.get(k.toLowerCase()) ?? null,
    };
  };
  return {
    NextRequest: vi.fn(),
    NextResponse: {
      next: vi.fn(() => ({ type: "next", headers: mockHeaders() })),
      redirect: vi.fn((url, status) => ({ type: "redirect", url, status, headers: mockHeaders() })),
      json: vi.fn((body, init) => ({ type: "json", body, init })),
      rewrite: vi.fn((url) => ({ type: "rewrite", url, headers: mockHeaders() })),
    },
  };
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ createDb: vi.fn() }));
vi.mock("@/lib/tracking", () => ({ trackPageView: vi.fn(() => Promise.resolve()) }));
vi.mock("@/lib/cache", () => ({ createCache: () => ({ get: vi.fn(), set: vi.fn() }) }));

import { NextResponse } from "next/server";
import { _testHelpers, proxy } from "./proxy";
import { _testHelpers as rlTestHelpers } from "./lib/rate-limit";
import { auth } from "@/lib/auth";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";

const {
  isProtectedRoute,
  isNoIndexRoute,
  isProtectedApiRoute,
  markdownRejected,
  getRateLimitConfig,
  extractClientIp,
  skipStaticAssets,
  shouldTrackNavigation,
} = _testHelpers;

function makeRequest(
  pathname: string,
  accept?: string,
  method = "GET",
  extra?: Record<string, string>,
) {
  const headers = new Map<string, string>();
  if (accept !== undefined) headers.set("accept", accept);
  for (const [k, v] of Object.entries(extra ?? {})) headers.set(k.toLowerCase(), v);
  const url = {
    pathname,
    searchParams: new URLSearchParams(),
    clone() {
      const cloned = { ...this, searchParams: new URLSearchParams(this.searchParams) };
      cloned.clone = url.clone;
      return cloned;
    },
  };
  return {
    method,
    headers: { get: (k: string) => headers.get(k.toLowerCase()) ?? null },
    nextUrl: url,
  } as never;
}

describe("route & header classifiers", () => {
  it("classifies protected API routes (backup, media, admin, analytics, mcp, auth, writes)", () => {
    const cases: [string, string, boolean][] = [
      ["/api/backup", "GET", true],
      ["/api/backup/history", "GET", true],
      ["/api/backup/pull-key", "GET", true],
      ["/api/backup/pull-key", "POST", true],
      ["/api/backup/pull-key", "DELETE", true],
      ["/api/backup", "PUT", true],
      ["/api/backup", "DELETE", true],
      ["/api/backup/test", "POST", true],
      ["/api/backup/push", "POST", true],
      ["/api/backup/pull", "HEAD", false],
      ["/api/backup/pull", "POST", false],
      ["/api/backup/pull", "GET", false],
      ["/api/backup/pull/", "POST", true],
      ["/api/media", "GET", true],
      ["/api/media", "POST", true],
      ["/api/media/some-id", "GET", true],
      ["/api/media/some-id", "DELETE", true],
      ["/api/media/associate", "PATCH", true],
      ["/api/posts", "POST", true],
      ["/api/posts", "GET", false],
      ["/api/admin/posts", "GET", true],
      ["/api/admin/search", "GET", true],
      ["/api/analytics", "GET", true],
      ["/api/analytics/dashboard", "GET", true],
      ["/api/auth/callback", "POST", false],
      ["/api/mcp/register", "POST", true],
      ["/api/mcp/register", "GET", false],
      ["/api/mcp", "POST", false],
      ["/api/mcp/tools", "GET", false],
      ["/about", "GET", false],
    ];
    for (const [path, method, expected] of cases) {
      expect(isProtectedApiRoute(path, method)).toBe(expected);
    }
  });

  it("parses markdownRejected, extractClientIp, getRateLimitConfig, and isNoIndexRoute", () => {
    for (const [accept, rejected] of [
      ["text/html", false],
      ["text/markdown", false],
      ["text/markdown;q=0", true],
      ["text/markdown; q=0", true],
      ["text/markdown;q=0.0", true],
      ["text/markdown;q=0;profile=llm", true],
      ["text/html, text/markdown;q=0", true],
      ["text/markdown;q=0.5", false],
      ["text/markdown;q=1", false],
    ] as const) {
      expect(markdownRejected(accept)).toBe(rejected);
    }

    for (const [headers, ip] of [
      [{ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }, "1.2.3.4"],
      [{ "x-forwarded-for": "  9.9.9.9 , 5.5.5.5" }, "9.9.9.9"],
      [{ "x-real-ip": "10.0.0.1" }, "10.0.0.1"],
      [{}, "unknown"],
    ] as const) {
      expect(extractClientIp(makeRequest("/", undefined, "GET", { ...headers }))).toBe(ip);
    }

    const win = 60_000;
    for (const [path, method, cfg] of [
      ["/about", "GET", null],
      ["/api/auth/callback", "POST", null],
      ["/api/mcp/register", "POST", { limit: 10, windowMs: win }],
      ["/api/mcp/register", "GET", null],
      ["/api/mcp/token", "POST", { limit: 20, windowMs: win }],
      ["/api/mcp/token", "GET", { limit: 20, windowMs: win }],
      ["/api/mcp", "POST", null],
      ["/api/mcp/tools", "GET", null],
      ["/api/posts", "GET", { limit: 60, windowMs: win }],
      ["/api/search", "GET", { limit: 60, windowMs: win }],
      ["/api/authors/profile", "GET", { limit: 30, windowMs: win }],
    ] as const) {
      expect(getRateLimitConfig(path, method)).toEqual(cfg);
    }

    for (const [path, noIndex] of [
      ["/admin", true],
      ["/admin/posts/e8626021/edit", true],
      ["/login", true],
      ["/login/callback", true],
      ["/", false],
      ["/2025/06/post", false],
      ["/administrator", false],
      ["/login-help", false],
    ] as const) {
      expect(isNoIndexRoute(path)).toBe(noIndex);
    }
  });
});

describe("proxy — markdown, rate limiting, static bypass & headers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rlTestHelpers.reset();
    vi.mocked(auth).mockResolvedValue(null);
  });

  it("handles markdown content negotiation with Vary: Accept", async () => {
    for (const [path, target] of [
      ["/2025/03/hello-world", "/api/md/2025/03/hello-world"],
      ["/", "/api/md"],
    ]) {
      const res = (await proxy(makeRequest(path, "text/markdown"))) as unknown as {
        type: string;
        url: { pathname: string };
        headers: { get: (k: string) => string | null };
      };
      expect(res.type).toBe("rewrite");
      expect(res.url.pathname).toBe(target);
      expect(res.headers.get("Vary")).toBe("Accept");
    }

    vi.clearAllMocks();
    for (const [path, accept] of [
      ["/2025/03/hello-world", "text/html"],
      ["/2025/03/hello-world", "text/markdown;q=0"],
      ["/2025/03/hello-world", "text/markdown; q=0"],
      ["/2025/03/hello-world", "text/markdown;q=0;profile=llm"],
      ["/about", "text/markdown"],
    ]) {
      await proxy(makeRequest(path, accept));
      expect(NextResponse.rewrite).not.toHaveBeenCalled();
    }
  });

  it("enforces per-IP rate limits, runs auth before rate limit, and exempts auth/mcp", async () => {
    for (let i = 0; i < 60; i++) {
      await proxy(makeRequest("/api/posts", undefined, "GET", { "x-forwarded-for": "10.10.10.1" }));
    }
    const blocked = (await proxy(
      makeRequest("/api/posts", undefined, "GET", { "x-forwarded-for": "10.10.10.1" }),
    )) as unknown as { type: string; init: { status: number; headers: Record<string, string> } };
    expect(blocked.type).toBe("json");
    expect(blocked.init.status).toBe(429);
    expect(Number(blocked.init.headers["Retry-After"])).toBeGreaterThanOrEqual(1);

    const otherIp = (await proxy(
      makeRequest("/api/posts", undefined, "GET", { "x-forwarded-for": "10.10.10.2" }),
    )) as unknown as { type: string };
    expect(otherIp.type).not.toBe("json");

    const unauthReg = (await proxy(
      makeRequest("/api/mcp/register", undefined, "POST", { "x-forwarded-for": "10.10.10.3" }),
    )) as unknown as { type: string; init: { status: number } };
    expect(unauthReg.init.status).toBe(401);

    for (const [path, count] of [
      ["/api/auth/session", 200],
      ["/api/mcp/tools", 100],
    ] as const) {
      for (let i = 0; i < count; i++) {
        const res = (await proxy(
          makeRequest(path, undefined, "GET", { "x-forwarded-for": "10.10.10.4" }),
        )) as unknown as { type: string };
        expect(res.type).not.toBe("json");
      }
    }
  });

  it("prevents dot-path /api and /_next/data auth bypasses while skipping static assets", async () => {
    for (const path of [
      "/admin.rsc",
      "/admin/posts/example.json",
      "/_next/data/build/admin/posts.json",
    ]) {
      expect(isProtectedRoute(path)).toBe(true);
      expect(skipStaticAssets(makeRequest(path))).toBeNull();
    }

    for (const [path, method] of [
      ["/api/media/abc-123.png", "DELETE"],
      ["/api/media/abc-123.gif", "GET"],
      ["/api/posts/some-slug.bak", "PUT"],
      ["/api/admin/posts/x.json", "DELETE"],
      ["/index.php/foo", "GET"],
      ["/about", "GET"],
    ]) {
      expect(skipStaticAssets(makeRequest(path, undefined, method))).toBeNull();
    }

    for (const [path, method] of [
      ["/api/media/abc-123.png", "DELETE"],
      ["/api/media/abc-123.png", "GET"],
      ["/api/posts/foo.bar", "PUT"],
      ["/api/posts/foo.bar", "DELETE"],
    ]) {
      const res = (await proxy(makeRequest(path, undefined, method))) as unknown as {
        type: string;
        init: { status: number };
      };
      expect(res.type).toBe("json");
      expect(res.init.status).toBe(401);
    }

    vi.clearAllMocks();
    for (const path of ["/favicon.ico", "/_next/static/chunk.js", "/images/hero.png"]) {
      expect(skipStaticAssets(makeRequest(path))).not.toBeNull();
      await proxy(makeRequest(path));
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    }
  });

  it("applies public Cache-Control, analytics filtering, and X-Robots-Tag noindex", async () => {
    expect((await proxy(makeRequest("/"))).headers.get("cache-control")).toBe(
      PUBLIC_CONTENT_CACHE_CONTROL,
    );
    expect(
      (
        await proxy(makeRequest("/", undefined, "GET", { cookie: "authjs.session-token=abc" }))
      ).headers.get("cache-control"),
    ).toBeNull();
    expect((await proxy(makeRequest("/api/posts/demo"))).headers.get("cache-control")).toBe(
      PUBLIC_CONTENT_CACHE_CONTROL,
    );

    for (const [method, headers] of [
      ["HEAD", {}],
      ["POST", {}],
      ["GET", { "user-agent": "Uptime-Kuma/2.3.2" }],
      ["GET", { "next-router-prefetch": "1" }],
      ["GET", { "next-router-segment-prefetch": "/_tree" }],
      ["GET", { purpose: "prefetch" }],
      ["GET", { "sec-purpose": "prefetch;prerender" }],
    ] as const) {
      expect(shouldTrackNavigation(makeRequest("/", undefined, method, { ...headers }))).toBe(
        false,
      );
    }
    for (const headers of [{}, { rsc: "1" }, { "user-agent": "Googlebot/2.1" }]) {
      expect(shouldTrackNavigation(makeRequest("/", undefined, "GET", headers))).toBe(true);
    }

    expect(
      (await proxy(makeRequest("/admin/posts/e8626021/edit"))).headers.get("x-robots-tag"),
    ).toBe("noindex, nofollow");
    vi.mocked(auth).mockResolvedValue({ user: { email: "admin@example.com" } } as never);
    expect((await proxy(makeRequest("/admin"))).headers.get("x-robots-tag")).toBe(
      "noindex, nofollow",
    );
    expect((await proxy(makeRequest("/login"))).headers.get("x-robots-tag")).toBe(
      "noindex, nofollow",
    );
    for (const path of ["/", "/2025/06/ai-prefers-code-over-natural-language"]) {
      expect((await proxy(makeRequest(path))).headers.get("x-robots-tag")).toBeNull();
    }
  });
});
