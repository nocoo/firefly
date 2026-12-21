import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import {
  computePeriodDates,
  fillDailyByBotGaps,
  fillDailyGaps,
  formatPathAsTitle,
  getAiBotDetail,
  getAnalyticsAggregates,
  getAnalyticsDailyTrend,
  getAnalyticsOverview,
  getHumanDetail,
  getOtherBotDetail,
  getSearchDetail,
  recordPageView,
} from "./analytics";

const empty = { results: [], meta: { changes: 0, duration: 1 } };
const rows = <T>(results: T[]) => ({ results, meta: { changes: 0, duration: 1 } });

describe("analytics data layer", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  describe("recordPageView", () => {
    it("inserts human post views and increments view_count (swallowing update errors)", async () => {
      vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
      await recordPageView(db, {
        path: "/test",
        postId: "p1",
        referrer: "https://google.com",
        userAgent: "Mozilla/5.0",
        ipHash: "abc",
        country: "US",
        city: "NYC",
        deviceType: "desktop",
        browser: "Chrome",
        os: "macOS",
        isBot: false,
        sessionId: "s1",
      });
      expect(db.execute).toHaveBeenCalledTimes(2);
      expect(vi.mocked(db.execute).mock.calls[0][1]?.[11]).toBe(0);
      expect(vi.mocked(db.execute).mock.calls[1][1]).toEqual(["p1"]);

      vi.mocked(db.execute)
        .mockResolvedValueOnce({ changes: 1, duration: 1 })
        .mockRejectedValueOnce(new Error("fail"));
      await expect(recordPageView(db, { path: "/test", postId: "p1" })).resolves.toBeUndefined();
    });

    it.each([
      [
        "bot with postId",
        { path: "/test", postId: "p1", isBot: true, botName: "GPTBot", botCategory: "ai" },
        1,
      ],
      ["minimal view without postId", { path: "/min" }, 0],
    ])("inserts only page_view for %s", async (_label, input, expectedIsBot) => {
      vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
      await recordPageView(db, input);
      expect(db.execute).toHaveBeenCalledOnce();
      expect(vi.mocked(db.execute).mock.calls[0][1]?.[11]).toBe(expectedIsBot);
    });
  });

  describe("pure helpers", () => {
    it("fillDailyGaps fills ranges and returns [] when start > end", () => {
      expect(fillDailyGaps([], "2026-03-25", "2026-03-20")).toEqual([]);
      const res = fillDailyGaps(
        [{ date: "2026-03-20", human: 10, search: 2, ai: 1, otherBot: 0 }],
        "2026-03-20",
        "2026-03-22",
      );
      expect(res).toHaveLength(3);
      expect(res[0].human).toBe(10);
      expect(res[1]).toEqual({ date: "2026-03-21", human: 0, search: 0, ai: 0, otherBot: 0 });
    });

    it("fillDailyByBotGaps returns [] when empty and cartesian-fills bots x dates", () => {
      expect(fillDailyByBotGaps([], "2026-03-20", "2026-03-22")).toEqual([]);
      const res = fillDailyByBotGaps(
        [
          { date: "2026-03-20", botName: "Googlebot", count: 10 },
          { date: "2026-03-21", botName: "Bingbot", count: 5 },
        ],
        "2026-03-20",
        "2026-03-21",
      );
      expect(res).toHaveLength(4);
      expect(res.find((r) => r.date === "2026-03-21" && r.botName === "Googlebot")?.count).toBe(0);
      expect(res.find((r) => r.date === "2026-03-21" && r.botName === "Bingbot")?.count).toBe(5);
    });

    it.each([
      ["/", "Homepage"],
      ["/2026/03/hello-world", "2026 / 03 / hello-world"],
      ["/category/tech/", "category / tech"],
    ])("formatPathAsTitle(%j) -> %j", (path, title) => {
      expect(formatPathAsTitle(path)).toBe(title);
    });

    it("computePeriodDates returns YYYY-MM-DD ending yesterday with N-day inclusive span", () => {
      const { startDate, endDate } = computePeriodDates(7);
      const yesterday = new Date();
      yesterday.setUTCDate(yesterday.getUTCDate() - 1);
      expect(endDate).toBe(yesterday.toISOString().slice(0, 10));
      const diff =
        (new Date(`${endDate}T00:00:00Z`).getTime() -
          new Date(`${startDate}T00:00:00Z`).getTime()) /
        86_400_000;
      expect(diff).toBe(6);
    });
  });

  describe("summary queries", () => {
    it("getAnalyticsOverview computes pct deltas, 'new', and null for zero/missing rows", async () => {
      vi.mocked(db.firstOrNull)
        .mockResolvedValueOnce({ total: 100, human: 70, search: 20, ai: 5, other_bot: 5 })
        .mockResolvedValueOnce({ total: 50, human: 35, search: 0, ai: 0, other_bot: 0 })
        .mockResolvedValueOnce({ count: 10 })
        .mockResolvedValueOnce({ count: 5 });
      const res = await getAnalyticsOverview(db, 30);
      expect(res).toMatchObject({
        total: 100,
        totalDelta: 100,
        searchDelta: "new",
        uniqueVisitors: 10,
        uniqueVisitorsDelta: 100,
      });

      vi.mocked(db.firstOrNull).mockResolvedValue(null);
      expect(await getAnalyticsOverview(db, 30)).toMatchObject({
        total: 0,
        totalDelta: null,
        uniqueVisitors: 0,
        uniqueVisitorsDelta: null,
      });
    });

    it("getAnalyticsDailyTrend maps other_bot and zero-fills gaps", async () => {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      vi.mocked(db.query).mockResolvedValue(
        rows([{ date: yesterday, human: 5, search: 2, ai: 1, other_bot: 3 }]),
      );
      const trend = await getAnalyticsDailyTrend(db, 3);
      expect(trend).toHaveLength(3);
      expect(trend.find((r) => r.date === yesterday)).toMatchObject({ human: 5, otherBot: 3 });
    });

    it("getAnalyticsAggregates returns countries, platforms, and browsers", async () => {
      vi.mocked(db.query)
        .mockResolvedValueOnce(rows([{ country: "US", count: 10 }]))
        .mockResolvedValueOnce(rows([{ os: "macOS", count: 8 }]))
        .mockResolvedValueOnce(rows([{ browser: "Chrome", count: 9 }]));
      expect(await getAnalyticsAggregates(db, 30)).toEqual({
        countries: [{ country: "US", count: 10 }],
        platforms: [{ os: "macOS", count: 8 }],
        browsers: [{ browser: "Chrome", count: 9 }],
      });
    });
  });

  describe("source detail queries", () => {
    it("getHumanDetail resolves article titles, fallbacks on miss/error, maps devices, and handles null recent24h", async () => {
      vi.mocked(db.query)
        .mockResolvedValueOnce(
          rows([
            { path: "/2026/03/found", views: 10 },
            { path: "/2026/03/missing", views: 5 },
            { path: "/2026/03/err", views: 3 },
            { path: "/category/tech", views: 2 },
          ]),
        )
        .mockResolvedValueOnce(empty)
        .mockResolvedValueOnce(rows([{ device_type: "desktop", count: 10 }]))
        .mockResolvedValue(empty);
      vi.mocked(db.firstOrNull)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ title: "Found Title" })
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error("DB error"));

      const res = await getHumanDetail(db, 30);
      expect(res.type).toBe("human");
      expect(res.recent24h).toBe(0);
      expect(res.devices).toEqual([{ deviceType: "desktop", count: 10 }]);
      expect(res.topPages).toEqual([
        { path: "/2026/03/found", title: "Found Title", isPost: true, views: 10 },
        { path: "/2026/03/missing", title: "2026 / 03 / missing", isPost: false, views: 5 },
        { path: "/2026/03/err", title: "2026 / 03 / err", isPost: false, views: 3 },
        { path: "/category/tech", title: "category / tech", isPost: false, views: 2 },
      ]);
    });

    it("getSearchDetail & getAiBotDetail load bot breakdowns and resolve crawlerVsPage titles", async () => {
      vi.mocked(db.query)
        .mockResolvedValueOnce(rows([{ bot_name: "Googlebot", count: 5 }]))
        .mockResolvedValueOnce(empty)
        .mockResolvedValueOnce(rows([{ date: "2026-03-20", bot_name: "Googlebot", count: 5 }]))
        .mockResolvedValueOnce(
          rows([
            { bot_name: "Googlebot", path: "/2026/04/post-a", count: 5 },
            { bot_name: "Bingbot", path: "/robots.txt", count: 2 },
          ]),
        );
      vi.mocked(db.firstOrNull).mockResolvedValueOnce({ title: "Post A" });

      const search = await getSearchDetail(db, 3);
      expect(search.type).toBe("search");
      expect(search.bots).toEqual([{ botName: "Googlebot", count: 5 }]);
      expect(search.crawlerVsPage).toEqual([
        { botName: "Googlebot", path: "/2026/04/post-a", title: "Post A", count: 5 },
        { botName: "Bingbot", path: "/robots.txt", title: "robots.txt", count: 2 },
      ]);

      vi.mocked(db.query).mockResolvedValue(empty);
      const ai = await getAiBotDetail(db, 3);
      expect(ai).toEqual({ type: "ai", bots: [], topPages: [], dailyByBot: [] });
    });

    it("getOtherBotDetail maps category, social, monitor, and unknown bots", async () => {
      vi.mocked(db.query)
        .mockResolvedValueOnce(rows([{ category: "social", count: 5 }]))
        .mockResolvedValueOnce(rows([{ bot_name: "Twitterbot", count: 3 }]))
        .mockResolvedValueOnce(rows([{ bot_name: "UptimeRobot", count: 2 }]))
        .mockResolvedValueOnce(rows([{ bot_name: "Mystery", user_agent: "UA", count: 1 }]));

      expect(await getOtherBotDetail(db, 30)).toEqual({
        type: "other",
        byCategory: [{ category: "social", count: 5 }],
        socialBots: [{ botName: "Twitterbot", count: 3 }],
        monitorBots: [{ botName: "UptimeRobot", count: 2 }],
        unknownBots: [{ botName: "Mystery", userAgent: "UA", count: 1 }],
      });
    });
  });
});
