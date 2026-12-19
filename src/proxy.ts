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

// Routes that require authentication
const PROTECTED_PREFIXES = ["/admin"];
const NOINDEX_ROBOTS = "noindex, nofollow";

// Match blog post URLs: /YYYY/MM/slug
const BLOG_POST_ROUTE = /^\/(?<year>\d{4})\/(?<month>\d{2})\/(?<slug>[^/]+)\/?$/;

// API routes that require authentication (write operations)
const PROTECTED_API_METHODS = ["POST", "PUT", "DELETE", "PATCH"];

// Process-level redirect cache (24-hour TTL; redirects table is static seed data)
interface RedirectRow {
  id: string;
  source_path: string;
  target_path: string;
  status_code: number;
}
const redirectCache = createCache<Map<string, RedirectRow>>(24 * 60 * 60 * 1000);
let redirectInflight: Promise<Map<string, RedirectRow>> | null = null;

/**
 * Check if Accept header explicitly rejects text/markdown (q=0).
 * Handles optional whitespace and preceding parameters per RFC 9110.
 */
function markdownRejected(accept: string): boolean {
  // Split on comma to get individual media-range entries
  for (const entry of accept.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed.startsWith("text/markdown")) continue;
    // Check if this entry has q=0 (or q=0.0, q=0.000 etc.)
    if (/;\s*q\s*=\s*0(?:\.0+)?\s*(?:;|$)/.test(trimmed)) return true;
  }
  return false;
}

function isProtectedRoute(pathname: string): boolean {
  // skipProxyUrlNormalize keeps data URLs intact. Apply the same auth policy
  // to a page's data URL, including when Next normalizes it after proxy.
  const pagePath = pathname.replace(/^\/_next\/data\/[^/]+\/(.*)\.json$/, "/$1");
  return PROTECTED_PREFIXES.some((prefix) => pagePath.startsWith(prefix));
}

function isNoIndexRoute(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/login" ||
    pathname.startsWith("/login/")
  );
}

// ---------------------------------------------------------------------------
// Public API rate limiting
// ---------------------------------------------------------------------------

const MCP_REGISTER_PATH = "/api/mcp/register";
const MCP_TOKEN_PATH = "/api/mcp/token";
// Per-minute caps for public endpoints. MCP registration is a sensitive
// onboarding action so it's throttled more aggressively.
const RATE_LIMIT_WINDOW_MS = 60_000;
const MCP_REGISTER_LIMIT = 10;
const MCP_TOKEN_LIMIT = 20;
const PUBLIC_API_LIMIT = 60;
const AUTHOR_PROFILE_PATH = "/api/authors/profile";
const AUTHOR_PROFILE_LIMIT = 30;

interface RateLimitConfig {
  limit: number;
  windowMs: number;
}

/**
 * Decide whether a public API route should be rate-limited and, if so, with
 * which budget. Returns null when the route is exempt (auth, mcp other than
 * /register, or non-API paths).
 */
function getRateLimitConfig(pathname: string, method: string): RateLimitConfig | null {
  if (!pathname.startsWith("/api/")) return null;
  if (pathname.startsWith("/api/auth/")) return null;

  // /api/mcp/register: stricter cap. Only POST onboards a new client.
  if (pathname === MCP_REGISTER_PATH && method === "POST") {
    return { limit: MCP_REGISTER_LIMIT, windowMs: RATE_LIMIT_WINDOW_MS };
  }

  // /api/mcp/token: token exchange endpoint, rate-limited to prevent brute-force.
  if (pathname === MCP_TOKEN_PATH) {
    return { limit: MCP_TOKEN_LIMIT, windowMs: RATE_LIMIT_WINDOW_MS };
  }

  // All other /api/mcp routes are exempt (own auth + token-bound).
  if (pathname === "/api/mcp" || pathname.startsWith("/api/mcp/")) return null;

  if (pathname === AUTHOR_PROFILE_PATH && method === "GET") {
    return { limit: AUTHOR_PROFILE_LIMIT, windowMs: RATE_LIMIT_WINDOW_MS };
  }

  return { limit: PUBLIC_API_LIMIT, windowMs: RATE_LIMIT_WINDOW_MS };
}

/**
 * Extract the client IP from x-forwarded-for (first value) or fall back to
 * x-real-ip. Returns "unknown" so all unidentified callers share a single
 * bucket — far better than skipping the limiter entirely.
 */
function extractClientIp(request: NextRequest): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  return "unknown";
}

function isProtectedApiRoute(pathname: string, method: string): boolean {
  if (!pathname.startsWith("/api/")) return false;
  // Auth API routes are never protected (they handle auth themselves)
  if (pathname.startsWith("/api/auth/")) return false;
  // MCP registration requires admin auth
  if (pathname === "/api/mcp/register" && method === "POST") return true;
  // MCP has its own Bearer token auth — exempt both /api/mcp and /api/mcp/*
  if (pathname === "/api/mcp" || pathname.startsWith("/api/mcp/")) return false;
  // Admin API routes require auth for ALL methods (including GET)
  if (pathname.startsWith("/api/admin")) return true;
  // Analytics endpoints require admin auth for all methods (including GET)
  if (pathname.startsWith("/api/analytics")) return true;
  // Media endpoints require admin auth for all methods (including GET)
  if (pathname.startsWith("/api/media")) return true;
  // Backup endpoints require admin auth for all methods (including GET),
  // except the exact /api/backup/pull path which uses its own X-Webhook-Key auth.
  // IMPORTANT: Must NOT use startsWith("/api/backup/pull") — that would also
  // exempt /api/backup/pull-key, leaking the pull key to unauthenticated requests.
  if (pathname.startsWith("/api/backup")) {
    if (pathname === "/api/backup/pull") return false; // M2M, own auth
    return true;
  }
  return PROTECTED_API_METHODS.includes(method);
}

export async function proxy(request: NextRequest) {
  const response =
    httpsRedirect(request) ??
    skipStaticAssets(request) ??
    markdownNegotiation(request) ??
    (await authGuard(request)) ??
    rateLimitGuard(request) ??
    (await wordpressRedirect(request)) ??
    trackAnalyticsAndContinue(request);

  if (isNoIndexRoute(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", NOINDEX_ROBOTS);
  }
  return response;
}

// ---------------------------------------------------------------------------
// Stage 1: HTTPS redirect (production only, public hosts)
// ---------------------------------------------------------------------------

function httpsRedirect(request: NextRequest): NextResponse | null {
  // Skip when:
  // - No x-forwarded-proto (direct localhost access)
  // - Already HTTPS
  // - localhost/127.0.0.1 host (E2E tests, local dev)
  // - E2E mode explicitly enabled
  const proto = request.headers.get("x-forwarded-proto");
  const host = request.headers.get("host") ?? "";
  const isLocalhost = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  if (proto === "http" && process.env.NODE_ENV === "production" && !isLocalhost && !isE2EMode()) {
    const url = request.nextUrl.clone();
    url.protocol = "https";
    return NextResponse.redirect(url, 301);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Stage 2: Short-circuit static assets / _next internals
// (Exceptions:
//  - /api/* are never static assets — must continue to authGuard, even when
//    the path contains a dot (e.g. /api/media/<uuid>.png). Treating
//    dot-in-pathname as "static" let attackers bypass authGuard for any
//    /api/<...>.<ext> route.
//  - /index.php/* are WP legacy URLs needing redirect lookup.)
// ---------------------------------------------------------------------------

function skipStaticAssets(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  if (isProtectedRoute(pathname)) return null;
  if (pathname.startsWith("/_next/")) {
    return NextResponse.next();
  }
  if (
    pathname.includes(".") &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/index.php")
  ) {
    return applyPublicCacheControl(request, NextResponse.next());
  }
  return null;
}

// ---------------------------------------------------------------------------
// Stage 3: Markdown content negotiation (Accept: text/markdown)
// ---------------------------------------------------------------------------

function markdownNegotiation(request: NextRequest): NextResponse | null {
  const accept = request.headers.get("accept") ?? "";
  if (!accept.includes("text/markdown") || markdownRejected(accept)) {
    return null;
  }

  const { pathname } = request.nextUrl;

  // Homepage
  if (pathname === "/" || pathname === "") {
    return rewriteWithVary(request, "/api/md");
  }

  const postMatch = pathname.match(BLOG_POST_ROUTE);
  if (postMatch?.groups) {
    const { year, month, slug } = postMatch.groups;
    return rewriteWithVary(request, `/api/md/${year}/${month}/${slug}`);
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

// ---------------------------------------------------------------------------
// Stage 4: Auth guard — protect admin routes and write API endpoints
// ---------------------------------------------------------------------------

async function authGuard(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  const method = request.method;

  if (!isProtectedRoute(pathname) && !isProtectedApiRoute(pathname, method)) {
    return null;
  }

  // E2E auth bypass — only active when E2E_SKIP_AUTH is explicitly set.
  // Never set in production; E2E runner injects it for local E2E runs.
  if (isE2EMode()) return NextResponse.next();

  const session = await auth();
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", PRIVATE_NOCACHE);
  return response;
}

// ---------------------------------------------------------------------------
// Stage 5: Rate limit public API endpoints (only public paths reach here)
// ---------------------------------------------------------------------------

function rateLimitGuard(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  const rlConfig = getRateLimitConfig(pathname, request.method);
  if (!rlConfig) return null;

  const ip = extractClientIp(request);
  const result = rateLimit(`${pathname}:${ip}`, rlConfig.limit, rlConfig.windowMs);
  if (result.allowed) return null;

  const retryAfterSec = Math.max(1, Math.ceil(result.resetMs / 1000));
  return NextResponse.json(
    { error: "Too Many Requests" },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
        "X-RateLimit-Limit": String(rlConfig.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(retryAfterSec),
      },
    },
  );
}

// ---------------------------------------------------------------------------
// Stage 6: WordPress legacy redirect lookup (public routes only)
// ---------------------------------------------------------------------------

async function wordpressRedirect(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/") || pathname.startsWith("/login")) {
    return null;
  }

  // Hard redirect: /feed → /feed.xml (RSS subscribers from WordPress era)
  if (
    pathname === "/feed" ||
    pathname === "/feed/" ||
    pathname === "/index.php/feed" ||
    pathname === "/index.php/feed/"
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/feed.xml";
    return NextResponse.redirect(url, 301);
  }

  try {
    const workerUrl = process.env.WORKER_URL;
    const workerSecret = process.env.WORKER_SECRET;
    if (!workerUrl || !workerSecret) return null;

    let map = redirectCache.get();
    if (!map) {
      if (!redirectInflight) {
        const db = createDb(workerUrl, workerSecret);
        redirectInflight = db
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

    // Try exact match, then with trailing slash (WP URLs stored with slash)
    const redirect = map.get(pathname) ?? map.get(`${pathname}/`);
    if (!redirect) return null;

    // Fire-and-forget: increment hit counter
    if (shouldTrackNavigation(request)) {
      const db = createDb(workerUrl, workerSecret);
      db.execute("UPDATE redirects SET hit_count = hit_count + 1 WHERE id = ?", [
        redirect.id,
      ]).catch(() => {
        // Ignore errors on hit counter update
      });
    }

    const url = request.nextUrl.clone();
    url.pathname = redirect.target_path;
    return NextResponse.redirect(url, redirect.status_code);
  } catch {
    // If redirect lookup fails, continue normally
    return null;
  }
}

// ---------------------------------------------------------------------------
// Stage 7: Fire-and-forget analytics + continue
// ---------------------------------------------------------------------------

function shouldTrackNavigation(request: NextRequest): boolean {
  return (
    request.method === "GET" &&
    request.headers.get("next-router-prefetch") === null &&
    request.headers.get("next-router-segment-prefetch") === null &&
    !/prefetch/i.test(request.headers.get("purpose") ?? "") &&
    !/prefetch/i.test(request.headers.get("sec-purpose") ?? "") &&
    detectBot(request.headers.get("user-agent")).botCategory !== "monitor"
  );
}

function applyPublicCacheControl(request: NextRequest, response: NextResponse): NextResponse {
  const { pathname } = request.nextUrl;
  const cookieHeader = request.headers.get("cookie");
  if (shouldCachePublicHtmlRequest(pathname, request.method, cookieHeader)) {
    response.headers.set("Cache-Control", PUBLIC_CONTENT_CACHE_CONTROL);
    return response;
  }

  const apiCache = cacheControlForPublicApiGet(pathname, request.method);
  if (apiCache) {
    response.headers.set("Cache-Control", apiCache);
  }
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
    }).catch(() => {
      // Never let analytics break the response
    });
  }
  return applyPublicCacheControl(request, NextResponse.next());
}

export const config = {
  matcher: [
    // Match all routes except static files
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** @internal — exposed for unit tests only */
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
