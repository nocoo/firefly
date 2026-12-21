import type { Db } from "@/lib/db";
import type {
  AiBotDetailResponse,
  AnalyticsAggregates,
  AnalyticsDailyTrend,
  AnalyticsOverview,
  HumanDetailResponse,
  OtherBotDetailResponse,
  SearchDetailResponse,
  TopPageItem,
} from "@/models/analytics-types";
export const EXCLUDE_MONITORS =
  "(user_agent IS NULL OR user_agent NOT LIKE 'Uptime-Kuma/%') AND (bot_category IS NULL OR bot_category != 'monitor')";

export const TIME_WINDOW_WHERE = `viewed_at >= unixepoch('now', 'start of day', '-' || ? || ' days') AND viewed_at < unixepoch('now', 'start of day') AND ${EXCLUDE_MONITORS}`;

export const PREV_WINDOW_WHERE = `viewed_at >= unixepoch('now', 'start of day', '-' || (2 * ?) || ' days') AND viewed_at < unixepoch('now', 'start of day', '-' || ? || ' days') AND ${EXCLUDE_MONITORS}`;

export type SourceType = "human" | "search" | "ai" | "other";

export interface DailyRow {
  date: string;
  human: number;
  search: number;
  ai: number;
  otherBot: number;
}

export interface DailyByBotRow {
  date: string;
  botName: string;
  count: number;
}

export interface RecordPageViewInput {
  path: string;
  postId?: string | null | undefined;
  referrer?: string | null | undefined;
  userAgent?: string | null | undefined;
  ipHash?: string | null | undefined;
  country?: string | null | undefined;
  city?: string | null | undefined;
  deviceType?: string | null | undefined;
  browser?: string | null | undefined;
  os?: string | null | undefined;
  isBot?: boolean | undefined;
  botName?: string | null | undefined;
  botCategory?: string | null | undefined;
  sessionId?: string | null | undefined;
}

export const ARTICLE_PATH_RE = /^\/(\d{4})\/(\d{2})\/([^/]+)\/?$/;

const SOURCE_CONDITIONS: Record<SourceType, string> = {
  human: "is_bot = 0",
  search: "is_bot = 1 AND bot_category = 'search'",
  ai: "is_bot = 1 AND bot_category = 'ai'",
  other: "is_bot = 1 AND COALESCE(bot_category, 'other') NOT IN ('search', 'ai')",
};

export function sourceCondition(type: SourceType): string {
  return SOURCE_CONDITIONS[type];
}

function utcDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const end = new Date(`${endDate}T00:00:00Z`);
  for (let d = new Date(`${startDate}T00:00:00Z`); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

export function fillDailyGaps(rows: DailyRow[], startDate: string, endDate: string): DailyRow[] {
  const map = new Map(rows.map((r) => [r.date, r]));
  return utcDateRange(startDate, endDate).map(
    (date) => map.get(date) ?? { date, human: 0, search: 0, ai: 0, otherBot: 0 },
  );
}

export function fillDailyByBotGaps(
  rows: DailyByBotRow[],
  startDate: string,
  endDate: string,
): DailyByBotRow[] {
  const botNames = [...new Set(rows.map((r) => r.botName))];
  if (botNames.length === 0) return [];
  const lookup = new Map(rows.map((r) => [`${r.date}|${r.botName}`, r.count]));
  return utcDateRange(startDate, endDate).flatMap((date) =>
    botNames.map((botName) => ({ date, botName, count: lookup.get(`${date}|${botName}`) ?? 0 })),
  );
}

export function formatPathAsTitle(path: string): string {
  if (path === "/") return "Homepage";
  return path.replace(/^\//, "").replace(/\/$/, "").replace(/\//g, " / ");
}

export async function lookupPostTitleBySlug(db: Db, slug: string): Promise<string | null> {
  try {
    const post = await db.firstOrNull<{ title: string }>(
      "SELECT title FROM posts WHERE slug = ? AND status = 'published'",
      [slug],
    );
    return post?.title ?? null;
  } catch {
    return null;
  }
}

async function resolvePageTitle(db: Db, path: string): Promise<{ title: string; isPost: boolean }> {
  const match = path.match(ARTICLE_PATH_RE);
  if (match) {
    const title = await lookupPostTitleBySlug(db, match[3]);
    if (title) return { title, isPost: true };
  }
  return { title: formatPathAsTitle(path), isPost: false };
}

export async function resolveTopPages(
  db: Db,
  rows: { path: string; views: number }[],
): Promise<TopPageItem[]> {
  return Promise.all(
    rows.map(async (row) => {
      const { title, isPost } = await resolvePageTitle(db, row.path);
      return { path: row.path, title, isPost, views: row.views };
    }),
  );
}

export function computePeriodDates(days: number): { startDate: string; endDate: string } {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const day = now.getUTCDate();
  return {
    startDate: new Date(Date.UTC(y, m, day - days)).toISOString().slice(0, 10),
    endDate: new Date(Date.UTC(y, m, day - 1)).toISOString().slice(0, 10),
  };
}

export async function recordPageView(db: Db, input: RecordPageViewInput): Promise<void> {
  await db.execute(
    `INSERT INTO page_views (id, post_id, path, referrer, user_agent, ip_hash, country, city, device_type, browser, os, is_bot, bot_name, bot_category, session_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      input.postId ?? null,
      input.path,
      input.referrer ?? null,
      input.userAgent ?? null,
      input.ipHash ?? null,
      input.country ?? null,
      input.city ?? null,
      input.deviceType ?? null,
      input.browser ?? null,
      input.os ?? null,
      input.isBot ? 1 : 0,
      input.botName ?? null,
      input.botCategory ?? null,
      input.sessionId ?? null,
    ],
  );

  if (input.postId && !input.isBot) {
    await db
      .execute("UPDATE posts SET view_count = view_count + 1 WHERE id = ?", [input.postId])
      .catch(() => undefined);
  }
}

async function topDimension<T>(
  db: Db,
  expr: string,
  alias: string,
  days: number,
  extraWhere = "",
  limit?: number,
  countAlias = "count",
): Promise<T[]> {
  const where = extraWhere ? `${TIME_WINDOW_WHERE} AND ${extraWhere}` : TIME_WINDOW_WHERE;
  const limitClause = limit ? ` LIMIT ${limit}` : "";
  const { results } = await db.query<T>(
    `SELECT ${expr} AS ${alias}, COUNT(*) AS ${countAlias}
     FROM page_views WHERE ${where}
     GROUP BY 1 ORDER BY ${countAlias} DESC${limitClause}`,
    [days],
  );
  return results;
}

const mapBots = (rows: { bot_name: string; count: number }[]) =>
  rows.map((r) => ({ botName: r.bot_name, count: r.count }));

interface SourceCounts {
  total: number;
  human: number;
  search: number;
  ai: number;
  other_bot: number;
}

const SOURCE_COUNTS_SELECT = `
  SELECT
    COUNT(*) AS total,
    SUM(CASE WHEN is_bot = 0 THEN 1 ELSE 0 END) AS human,
    SUM(CASE WHEN is_bot = 1 AND bot_category = 'search' THEN 1 ELSE 0 END) AS search,
    SUM(CASE WHEN is_bot = 1 AND bot_category = 'ai' THEN 1 ELSE 0 END) AS ai,
    SUM(CASE WHEN is_bot = 1 AND COALESCE(bot_category, 'other') NOT IN ('search', 'ai') THEN 1 ELSE 0 END) AS other_bot
  FROM page_views`;

function pct(curr: number, prev: number): number | "new" | null {
  if (prev === 0) return curr > 0 ? "new" : null;
  return Math.round(((curr - prev) / prev) * 100);
}

function normalizeCounts(row: SourceCounts | null) {
  return {
    total: row?.total ?? 0,
    human: row?.human ?? 0,
    search: row?.search ?? 0,
    ai: row?.ai ?? 0,
    otherBot: row?.other_bot ?? 0,
  };
}

export async function getAnalyticsOverview(db: Db, days: number): Promise<AnalyticsOverview> {
  const [current, previous, uniqueCurrent, uniquePrevious] = await Promise.all([
    db.firstOrNull<SourceCounts>(`${SOURCE_COUNTS_SELECT} WHERE ${TIME_WINDOW_WHERE}`, [days]),
    db.firstOrNull<SourceCounts>(`${SOURCE_COUNTS_SELECT} WHERE ${PREV_WINDOW_WHERE}`, [
      days,
      days,
    ]),
    db.firstOrNull<{ count: number }>(
      `SELECT COUNT(DISTINCT ip_hash) AS count FROM page_views WHERE ${TIME_WINDOW_WHERE} AND is_bot = 0 AND ip_hash IS NOT NULL`,
      [days],
    ),
    db.firstOrNull<{ count: number }>(
      `SELECT COUNT(DISTINCT ip_hash) AS count FROM page_views WHERE ${PREV_WINDOW_WHERE} AND is_bot = 0 AND ip_hash IS NOT NULL`,
      [days, days],
    ),
  ]);

  const c = normalizeCounts(current);
  const p = normalizeCounts(previous);
  const uvCur = uniqueCurrent?.count ?? 0;
  const uvPrev = uniquePrevious?.count ?? 0;

  return {
    ...c,
    uniqueVisitors: uvCur,
    totalDelta: pct(c.total, p.total),
    humanDelta: pct(c.human, p.human),
    searchDelta: pct(c.search, p.search),
    aiDelta: pct(c.ai, p.ai),
    otherBotDelta: pct(c.otherBot, p.otherBot),
    uniqueVisitorsDelta: pct(uvCur, uvPrev),
  };
}

export async function getAnalyticsDailyTrend(db: Db, days: number): Promise<AnalyticsDailyTrend[]> {
  const { results } = await db.query<{
    date: string;
    human: number;
    search: number;
    ai: number;
    other_bot: number;
  }>(
    `SELECT date(viewed_at, 'unixepoch') AS date,
            SUM(CASE WHEN is_bot = 0 THEN 1 ELSE 0 END) AS human,
            SUM(CASE WHEN is_bot = 1 AND bot_category = 'search' THEN 1 ELSE 0 END) AS search,
            SUM(CASE WHEN is_bot = 1 AND bot_category = 'ai' THEN 1 ELSE 0 END) AS ai,
            SUM(CASE WHEN is_bot = 1 AND COALESCE(bot_category, 'other') NOT IN ('search', 'ai') THEN 1 ELSE 0 END) AS other_bot
     FROM page_views WHERE ${TIME_WINDOW_WHERE} GROUP BY date ORDER BY date ASC`,
    [days],
  );

  const { startDate, endDate } = computePeriodDates(days);
  return fillDailyGaps(
    results.map((r) => ({
      date: r.date,
      human: r.human,
      search: r.search,
      ai: r.ai,
      otherBot: r.other_bot,
    })),
    startDate,
    endDate,
  );
}

export async function getAnalyticsAggregates(db: Db, days: number): Promise<AnalyticsAggregates> {
  const [countries, platforms, browsers] = await Promise.all([
    topDimension<{ country: string; count: number }>(
      db,
      "COALESCE(country, 'Unknown')",
      "country",
      days,
      "",
      20,
    ),
    topDimension<{ os: string; count: number }>(
      db,
      "COALESCE(os, 'Unknown')",
      "os",
      days,
      "is_bot = 0",
      20,
    ),
    topDimension<{ browser: string; count: number }>(
      db,
      "COALESCE(browser, 'Unknown')",
      "browser",
      days,
      "is_bot = 0",
      20,
    ),
  ]);
  return { countries, platforms, browsers };
}

export async function getHumanDetail(db: Db, days: number): Promise<HumanDetailResponse> {
  const human = sourceCondition("human");
  const [topPagesRaw, topReferrers, devices, browsers, os, countries, cities, recent24h] =
    await Promise.all([
      topDimension<{ path: string; views: number }>(db, "path", "path", days, human, 20, "views"),
      db.query<{ referrer: string; views: number }>(
        `SELECT REPLACE(
           CASE WHEN INSTR(SUBSTR(referrer, INSTR(referrer, '://') + 3), '/') > 0
                THEN SUBSTR(referrer, INSTR(referrer, '://') + 3, INSTR(SUBSTR(referrer, INSTR(referrer, '://') + 3), '/') - 1)
                ELSE SUBSTR(referrer, INSTR(referrer, '://') + 3) END,
           'www.', ''
         ) AS referrer, COUNT(*) AS views
         FROM page_views WHERE ${TIME_WINDOW_WHERE} AND ${human} AND referrer IS NOT NULL AND referrer != ''
         GROUP BY 1 HAVING referrer != '' ORDER BY views DESC LIMIT 20`,
        [days],
      ),
      topDimension<{ device_type: string; count: number }>(
        db,
        "COALESCE(device_type, 'unknown')",
        "device_type",
        days,
        human,
      ),
      topDimension<{ browser: string; count: number }>(
        db,
        "COALESCE(browser, 'Unknown')",
        "browser",
        days,
        human,
        10,
      ),
      topDimension<{ os: string; count: number }>(
        db,
        "COALESCE(os, 'Unknown')",
        "os",
        days,
        human,
        10,
      ),
      topDimension<{ country: string; count: number }>(
        db,
        "COALESCE(country, 'Unknown')",
        "country",
        days,
        human,
        20,
      ),
      topDimension<{ city: string; count: number }>(
        db,
        "city",
        "city",
        days,
        `${human} AND city IS NOT NULL AND city != ''`,
        20,
      ),
      db.firstOrNull<{ count: number }>(
        `SELECT COUNT(*) AS count FROM page_views WHERE viewed_at >= unixepoch('now') - 86400 AND is_bot = 0 AND ${EXCLUDE_MONITORS}`,
      ),
    ]);

  return {
    type: "human",
    topPages: await resolveTopPages(db, topPagesRaw),
    topReferrers: topReferrers.results,
    devices: devices.map((r) => ({ deviceType: r.device_type, count: r.count })),
    browsers,
    os,
    countries,
    cities,
    recent24h: recent24h?.count ?? 0,
  };
}

async function loadBotDetail(db: Db, days: number, source: SourceType) {
  const cond = sourceCondition(source);
  const { startDate, endDate } = computePeriodDates(days);
  const [bots, topPagesRaw, dailyByBotRaw] = await Promise.all([
    topDimension<{ bot_name: string; count: number }>(
      db,
      "COALESCE(bot_name, 'Unknown')",
      "bot_name",
      days,
      cond,
      20,
    ),
    topDimension<{ path: string; views: number }>(db, "path", "path", days, cond, 20, "views"),
    db.query<{ date: string; bot_name: string; count: number }>(
      `SELECT date(viewed_at, 'unixepoch') AS date, COALESCE(bot_name, 'Unknown') AS bot_name, COUNT(*) AS count
       FROM page_views WHERE ${TIME_WINDOW_WHERE} AND ${cond} GROUP BY date, bot_name ORDER BY date ASC`,
      [days],
    ),
  ]);

  return {
    bots: mapBots(bots),
    topPages: await resolveTopPages(db, topPagesRaw),
    dailyByBot: fillDailyByBotGaps(
      dailyByBotRaw.results.map((r) => ({ date: r.date, botName: r.bot_name, count: r.count })),
      startDate,
      endDate,
    ),
  };
}

export async function getSearchDetail(db: Db, days: number): Promise<SearchDetailResponse> {
  const cond = sourceCondition("search");
  const [base, crawlerVsPageRaw] = await Promise.all([
    loadBotDetail(db, days, "search"),
    db.query<{ bot_name: string; path: string; count: number }>(
      `SELECT COALESCE(bot_name, 'Unknown') AS bot_name, path, COUNT(*) AS count
       FROM page_views WHERE ${TIME_WINDOW_WHERE} AND ${cond}
       GROUP BY bot_name, path ORDER BY count DESC LIMIT 50`,
      [days],
    ),
  ]);
  const crawlerVsPage = await Promise.all(
    crawlerVsPageRaw.results.map(async (r) => ({
      botName: r.bot_name,
      path: r.path,
      title: (await resolvePageTitle(db, r.path)).title,
      count: r.count,
    })),
  );
  return { type: "search", ...base, crawlerVsPage };
}

export async function getAiBotDetail(db: Db, days: number): Promise<AiBotDetailResponse> {
  return { type: "ai", ...(await loadBotDetail(db, days, "ai")) };
}

export async function getOtherBotDetail(db: Db, days: number): Promise<OtherBotDetailResponse> {
  const [byCategory, socialBots, monitorBots, unknownBots] = await Promise.all([
    topDimension<{ category: string; count: number }>(
      db,
      "COALESCE(bot_category, 'other')",
      "category",
      days,
      sourceCondition("other"),
    ),
    topDimension<{ bot_name: string; count: number }>(
      db,
      "COALESCE(bot_name, 'Unknown')",
      "bot_name",
      days,
      "is_bot = 1 AND bot_category = 'social'",
      20,
    ),
    topDimension<{ bot_name: string; count: number }>(
      db,
      "COALESCE(bot_name, 'Unknown')",
      "bot_name",
      days,
      "is_bot = 1 AND bot_category = 'monitor'",
      20,
    ),
    db.query<{ bot_name: string; user_agent: string; count: number }>(
      `SELECT COALESCE(bot_name, 'Unknown') AS bot_name, COALESCE(user_agent, '') AS user_agent, COUNT(*) AS count
       FROM page_views WHERE ${TIME_WINDOW_WHERE} AND is_bot = 1 AND (bot_category IS NULL OR bot_category = 'other')
       GROUP BY bot_name, user_agent ORDER BY count DESC LIMIT 20`,
      [days],
    ),
  ]);

  return {
    type: "other",
    byCategory,
    socialBots: mapBots(socialBots),
    monitorBots: mapBots(monitorBots),
    unknownBots: unknownBots.results.map((r) => ({
      botName: r.bot_name,
      userAgent: r.user_agent,
      count: r.count,
    })),
  };
}
