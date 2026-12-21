import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isE2EMode } from "@/lib/auth-utils";
import { createDb } from "@/lib/db";
import { trackPageView } from "@/lib/tracking";
import { createCache } from "@/lib/cache";
import { rateLimit } from "@/lib/rate-limit";
import { detectBot } from "@/models/analytics";
import {
  PRIVATE_NOCACHE,
  PUBLIC_CONTENT_CACHE_CONTROL,
  cacheControlForPublicApiGet,
  shouldCachePublicHtmlRequest,
} from "@/lib/public-http-cache";

const BLOG_POST_ROUTE = /^\/(?<year>\d{4})\/(?<month>\d{2})\/(?<slug>[^/]+)\/?$/;
const LEGACY_FEED_ROUTE = /^\/(?:index\.php\/)?feed\/?$/;
const PROTECTED_API_METHODS = new Set(["POST", "PUT", "DELETE", "PATCH"]);
const ADMIN_API_PREFIXES = ["/api/admin", "/api/analytics", "/api/media"];
const rl = (limit: number) => ({ limit, windowMs: 60_000 });

interface RedirectRow {
  id: string;
  source_path: string;
  target_path: string;
  status_code: number;
}
const redirectCache = createCache<Map<string, RedirectRow>>(24 * 60 * 60 * 1000);
let redirectInflight: Promise<Map<string, RedirectRow>> | null = null;

const markdownRejected = (accept: string) =>
  accept.split(",").some((entry) => {
    const t = entry.trim();
    return t.startsWith("text/markdown") && /;\s*q\s*=\s*0(?:\.0+)?\s*(?:;|$)/.test(t);
  });

// skipProxyUrlNormalize keeps /_next/data URLs intact; enforce the same auth policy on them.
const isProtectedRoute = (pathname: string) =>
  pathname.replace(/^\/_next\/data\/[^/]+\/(.*)\.json$/, "/$1").startsWith("/admin");

const isNoIndexRoute = (pathname: string) => /^\/(?:admin|login)(?:\/|$)/.test(pathname);

function getRateLimitConfig(pathname: string, method: string) {
  if (!pathname.startsWith("/api/") || pathname.startsWith("/api/auth/")) return null;
  if (pathname === "/api/mcp/register" && method === "POST") return rl(10);
  if (pathname === "/api/mcp/token") return rl(20);
  if (pathname === "/api/mcp" || pathname.startsWith("/api/mcp/")) return null;
  if (pathname === "/api/authors/profile" && method === "GET") return rl(30);
  return rl(60);
}

const extractClientIp = (req: NextRequest) =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  req.headers.get("x-real-ip")?.trim() ||
  "unknown";

function isProtectedApiRoute(pathname: string, method: string): boolean {
  if (!pathname.startsWith("/api/") || pathname.startsWith("/api/auth/")) return false;
  if (pathname === "/api/mcp/register" && method === "POST") return true;
  if (pathname === "/api/mcp" || pathname.startsWith("/api/mcp/")) return false;
  if (ADMIN_API_PREFIXES.some((p) => pathname.startsWith(p))) return true;
  // Exact-match exemption so /api/backup/pull-key and /api/backup/pull/ stay protected.
  if (pathname.startsWith("/api/backup")) return pathname !== "/api/backup/pull";
  return PROTECTED_API_METHODS.has(method);
}

export async function proxy(request: NextRequest) {
  const response =
    skipStaticAssets(request) ??
    markdownNegotiation(request) ??
    (await authGuard(request)) ??
    rateLimitGuard(request) ??
    (await wordpressRedirect(request)) ??
    trackAnalyticsAndContinue(request);

  if (isNoIndexRoute(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

function skipStaticAssets(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  if (isProtectedRoute(pathname)) return null;
  if (pathname.startsWith("/_next/")) return NextResponse.next();
  // Never treat /api/* (e.g. /api/media/<id>.png) or /index.php/* as static assets.
  if (
    pathname.includes(".") &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/index.php")
  ) {
    return applyPublicCacheControl(request, NextResponse.next());
  }
  return null;
}

function rewriteWithVary(request: NextRequest, newPath: string): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = newPath;
  const response = NextResponse.rewrite(url);
  response.headers.set("Vary", "Accept");
  return response;
}

function markdownNegotiation(request: NextRequest): NextResponse | null {
  const accept = request.headers.get("accept") ?? "";
  if (!accept.includes("text/markdown") || markdownRejected(accept)) return null;

  const { pathname } = request.nextUrl;
  if (pathname === "/" || pathname === "") return rewriteWithVary(request, "/api/md");
  const m = pathname.match(BLOG_POST_ROUTE)?.groups;
  return m ? rewriteWithVary(request, `/api/md/${m.year}/${m.month}/${m.slug}`) : null;
}

async function authGuard(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  if (!isProtectedRoute(pathname) && !isProtectedApiRoute(pathname, request.method)) return null;
  if (isE2EMode()) return NextResponse.next();

  if (!(await auth())) {
    if (pathname.startsWith("/api/"))
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", PRIVATE_NOCACHE);
  return response;
}

function rateLimitGuard(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  const cfg = getRateLimitConfig(pathname, request.method);
  if (!cfg) return null;

  const result = rateLimit(`${pathname}:${extractClientIp(request)}`, cfg.limit, cfg.windowMs);
  if (result.allowed) return null;

  const retryAfter = String(Math.max(1, Math.ceil(result.resetMs / 1000)));
  return NextResponse.json(
    { error: "Too Many Requests" },
    {
      status: 429,
      headers: {
        "Retry-After": retryAfter,
        "X-RateLimit-Limit": String(cfg.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": retryAfter,
      },
    },
  );
}

async function wordpressRedirect(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/") || pathname.startsWith("/login")) return null;

  if (LEGACY_FEED_ROUTE.test(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/feed.xml";
    return NextResponse.redirect(url, 301);
  }

  try {
    const { WORKER_URL: workerUrl, WORKER_SECRET: workerSecret } = process.env;
    if (!workerUrl || !workerSecret) return null;

    let map = redirectCache.get();
    if (!map) {
      if (!redirectInflight) {
        redirectInflight = createDb(workerUrl, workerSecret)
          .query<RedirectRow>("SELECT id, source_path, target_path, status_code FROM redirects")
          .then(({ results }) => {
            const loaded = new Map(results.map((r) => [r.source_path, r]));
            redirectCache.set(loaded);
            return loaded;
          })
          .finally(() => {
            redirectInflight = null;
          });
      }
      map = await redirectInflight;
    }

    const redirect = map.get(pathname) ?? map.get(`${pathname}/`);
    if (!redirect) return null;

    if (shouldTrackNavigation(request)) {
      createDb(workerUrl, workerSecret)
        .execute("UPDATE redirects SET hit_count = hit_count + 1 WHERE id = ?", [redirect.id])
        .catch(() => undefined);
    }

    const url = request.nextUrl.clone();
    url.pathname = redirect.target_path;
    return NextResponse.redirect(url, redirect.status_code);
  } catch {
    return null;
  }
}

function shouldTrackNavigation(request: NextRequest): boolean {
  const h = request.headers;
  return (
    request.method === "GET" &&
    h.get("next-router-prefetch") === null &&
    h.get("next-router-segment-prefetch") === null &&
    !/prefetch/i.test(h.get("purpose") ?? "") &&
    !/prefetch/i.test(h.get("sec-purpose") ?? "") &&
    detectBot(h.get("user-agent")).botCategory !== "monitor"
  );
}

function applyPublicCacheControl(request: NextRequest, response: NextResponse): NextResponse {
  const { pathname } = request.nextUrl;
  const cacheControl = shouldCachePublicHtmlRequest(
    pathname,
    request.method,
    request.headers.get("cookie"),
  )
    ? PUBLIC_CONTENT_CACHE_CONTROL
    : cacheControlForPublicApiGet(pathname, request.method);
  if (cacheControl) response.headers.set("Cache-Control", cacheControl);
  return response;
}

function trackAnalyticsAndContinue(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (
    shouldTrackNavigation(request) &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/admin") &&
    !pathname.startsWith("/login")
  ) {
    trackPageView({
      path: pathname,
      userAgent: request.headers.get("user-agent"),
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      referrer: request.headers.get("referer"),
      country: request.headers.get("cf-ipcountry") ?? null,
      city: request.headers.get("cf-ipcity") ?? null,
    }).catch(() => undefined);
  }
  return applyPublicCacheControl(request, NextResponse.next());
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };

export const _testHelpers = {
  isProtectedRoute,
  isNoIndexRoute,
  isProtectedApiRoute,
  markdownRejected,
  getRateLimitConfig,
  extractClientIp,
  skipStaticAssets,
  shouldTrackNavigation,
};
