import dns from "node:dns";
import { load } from "cheerio/slim";

export interface UnfurlRawResult {
  url: string;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  pageTitle: string | null;
  bodyText: string;
  readmeImage: string | null;
}

export class UnfurlError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "UnfurlError";
  }
}

const DNS_TIMEOUT_MS = 5_000;
const FETCH_TIMEOUT_MS = 10_000;
const README_TIMEOUT_MS = 5_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const MAX_UNFURL_BODY_CHARS = 3000;
const USER_AGENT = "FireflyBot/1.0 (link preview)";
const IP_LITERAL_RE = /^[\d.]+$|^\[/;
const PRIVATE_HOST_RE =
  /^(?:localhost|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|::1?$|f[cd])/;
const GITHUB_REPO_RE = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/?$/;
const GITHUB_SPECIAL = new Set([
  "gist",
  "settings",
  "notifications",
  "explore",
  "topics",
  "trending",
  "collections",
  "sponsors",
  "orgs",
  "features",
]);

function isPrivateHost(host: string): boolean {
  return PRIVATE_HOST_RE.test(host.toLowerCase().replace(/^\[|\]$/g, ""));
}

export function validateUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new UnfurlError("Invalid URL format", 400);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UnfurlError(`URL not allowed: protocol "${parsed.protocol}" is not permitted`, 400);
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new UnfurlError("URL not allowed: private network", 400);
  }
  return parsed;
}

export async function resolveAndValidateHostname(hostname: string): Promise<void> {
  if (IP_LITERAL_RE.test(hostname)) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let addresses: dns.LookupAddress[];
  try {
    addresses = await Promise.race([
      dns.promises.lookup(hostname, { family: 0, all: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("DNS timeout")), DNS_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    throw new UnfurlError(
      `DNS resolution failed: ${err instanceof Error ? err.message : "DNS resolution failed"}`,
      400,
    );
  } finally {
    clearTimeout(timer);
  }

  for (const { address } of addresses) {
    const normalized = address.startsWith("::ffff:") ? address.slice(7) : address;
    if (isPrivateHost(normalized)) {
      throw new UnfurlError("URL not allowed: resolves to private network", 400);
    }
  }
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  redirect?: RequestRedirect,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "GET",
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
      ...(redirect ? { redirect } : {}),
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readBodyWithCap(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new UnfurlError("No response body", 502);

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_RESPONSE_BYTES) {
      reader.cancel();
      chunks.push(value.slice(0, value.byteLength - (totalBytes - MAX_RESPONSE_BYTES)));
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

export async function fetchHtml(url: string): Promise<string> {
  let currentUrl = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const parsed = validateUrl(currentUrl);
    await resolveAndValidateHostname(parsed.hostname);

    let response: Response;
    try {
      response = await fetchWithTimeout(parsed.href, FETCH_TIMEOUT_MS, "manual");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown fetch error";
      throw new UnfurlError(`Failed to fetch URL: ${msg}`, 502);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new UnfurlError("Redirect without Location header", 502);
      currentUrl = new URL(location, currentUrl).href;
      continue;
    }
    if (!response.ok) throw new UnfurlError(`Failed to fetch URL: HTTP ${response.status}`, 502);

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html")) {
      throw new UnfurlError(`Unsupported content type: ${contentType || "none"}`, 502);
    }
    return readBodyWithCap(response);
  }
  throw new UnfurlError("Too many redirects", 502);
}

export function extractOgMetadata(html: string) {
  const $ = load(html);
  const meta = (selector: string) => $(selector).first().attr("content") || null;
  const pageTitle = $("title").first().text().trim() || null;
  return {
    ogTitle: meta('meta[property="og:title"]'),
    ogDescription: meta('meta[property="og:description"]') ?? meta('meta[name="description"]'),
    ogImage: meta('meta[property="og:image"]'),
    pageTitle,
  };
}

export function extractBodyText(html: string): string {
  const stripped = html
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]+>/g, " ");
  const decoded = load(`<div>${stripped}</div>`)("div").text();
  return decoded.replace(/\s+/g, " ").trim().slice(0, MAX_UNFURL_BODY_CHARS);
}

export async function fetchGitHubReadmeImage(url: string): Promise<string | null> {
  const match = url.match(GITHUB_REPO_RE);
  if (!match) return null;
  const [, owner, rawRepo] = match;
  if (GITHUB_SPECIAL.has(owner)) return null;
  const repo = rawRepo.replace(/\.git$/, "");

  for (const branch of ["main", "master"]) {
    try {
      const res = await fetchWithTimeout(
        `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/README.md`,
        README_TIMEOUT_MS,
      );
      if (!res.ok) continue;
      const img = (await res.text()).match(/!\[[^\]]*\]\(([^)]+)\)/)?.[1];
      if (!img) continue;
      return img.startsWith("http")
        ? img
        : `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${img.replace(/^\.\//, "")}`;
    } catch {
      // Best-effort README image fallback.
    }
  }
  return null;
}

export async function unfurlUrl(url: string): Promise<UnfurlRawResult> {
  validateUrl(url);
  const html = await fetchHtml(url);
  const og = extractOgMetadata(html);
  const bodyText = extractBodyText(html);
  const ogImage = og.ogImage ? new URL(og.ogImage, url).href : null;
  const readmeImage = ogImage ? null : await fetchGitHubReadmeImage(url);
  return {
    url,
    ogTitle: og.ogTitle,
    ogDescription: og.ogDescription,
    ogImage,
    pageTitle: og.pageTitle,
    bodyText,
    readmeImage,
  };
}
