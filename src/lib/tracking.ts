import { createHash } from "node:crypto";
import { recordPageView } from "@/data/analytics";
import { createCache } from "@/lib/cache";
import { type Db, getDb } from "@/lib/db";
import { detectBot, parseDevice } from "@/models/analytics";

const ARTICLE_PATH_RE = /^\/(\d{4})\/(\d{2})\/([^/]+)\/?$/;
const slugCache = createCache<Map<string, string | null>>(5 * 60 * 1000);

export const _resetSlugCache = (): void => slugCache.invalidate();

const hashIp = (ip: string): string =>
  createHash("sha256")
    .update(`${ip}:${new Date().toISOString().slice(0, 10)}`)
    .digest("hex");

export async function resolvePostId(db: Db, path: string): Promise<string | null> {
  const slug = path.match(ARTICLE_PATH_RE)?.[3];
  if (!slug) return null;

  let map = slugCache.get();
  if (map?.has(slug)) return map.get(slug) ?? null;

  try {
    const row = await db.firstOrNull<{ id: string }>(
      "SELECT id FROM posts WHERE slug = ? AND status = 'published'",
      [slug],
    );
    const postId = row?.id ?? null;
    if (!map) {
      map = new Map();
      slugCache.set(map);
    }
    map.set(slug, postId);
    return postId;
  } catch {
    return null;
  }
}

export interface TrackPageViewInput {
  path: string;
  userAgent: string | null;
  ip: string | null;
  referrer: string | null;
  country: string | null;
  city: string | null;
}

export async function trackPageView(input: TrackPageViewInput): Promise<void> {
  try {
    const bot = detectBot(input.userAgent);
    if (bot.botCategory === "monitor") return;
    if (!process.env.WORKER_URL || !process.env.WORKER_SECRET) return;

    const db = getDb();
    const device = parseDevice(input.userAgent);
    await recordPageView(db, {
      path: input.path,
      postId: await resolvePostId(db, input.path),
      referrer: input.referrer,
      userAgent: input.userAgent,
      ipHash: input.ip ? hashIp(input.ip) : null,
      country: input.country,
      city: input.city,
      deviceType: device.deviceType,
      browser: device.browser,
      os: device.os,
      isBot: bot.isBot,
      botName: bot.botName,
      botCategory: bot.botCategory,
    });
  } catch (err) {
    console.error("Analytics tracking error:", err);
  }
}
