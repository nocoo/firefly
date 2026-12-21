import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

const { mockRecordPageView, mockFirstOrNull, mockGetDb } = vi.hoisted(() => {
  const mockFirstOrNull = vi.fn().mockResolvedValue(null);
  return {
    mockRecordPageView: vi.fn().mockResolvedValue(undefined),
    mockFirstOrNull,
    mockGetDb: vi.fn(() => ({ firstOrNull: mockFirstOrNull })),
  };
});

vi.mock("@/lib/db", () => ({ getDb: mockGetDb }));
vi.mock("@/data/analytics", () => ({ recordPageView: mockRecordPageView }));

import { _resetSlugCache, resolvePostId, type TrackPageViewInput, trackPageView } from "./tracking";

const base: TrackPageViewInput = {
  path: "/",
  userAgent: null,
  ip: null,
  referrer: null,
  country: null,
  city: null,
};

describe("tracking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetSlugCache();
    vi.stubEnv("WORKER_URL", "https://test.worker.dev");
    vi.stubEnv("WORKER_SECRET", "test-secret");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("records parsed device, daily-salted SHA-256 IP hash, and resolved postId", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-23T12:00:00Z"));
    mockFirstOrNull.mockResolvedValueOnce({ id: "post-123" });

    await trackPageView({
      ...base,
      path: "/2026/03/hello-world",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0.0.0 Safari/537.36",
      ip: "192.168.1.1",
      referrer: "https://google.com",
    });

    const first = mockRecordPageView.mock.calls[0][1];
    expect(first).toMatchObject({
      path: "/2026/03/hello-world",
      postId: "post-123",
      isBot: false,
      deviceType: "desktop",
      browser: "Chrome",
      os: "macOS",
    });
    expect(first.ipHash).toMatch(/^[a-f0-9]{64}$/);

    await trackPageView({ ...base, ip: "192.168.1.1" });
    expect(mockRecordPageView.mock.calls[1][1].ipHash).toBe(first.ipHash);
    await trackPageView({ ...base, ip: "10.0.0.2" });
    expect(mockRecordPageView.mock.calls[2][1].ipHash).not.toBe(first.ipHash);
    vi.setSystemTime(new Date("2026-03-24T12:00:00Z"));
    await trackPageView({ ...base, ip: "192.168.1.1" });
    expect(mockRecordPageView.mock.calls[3][1].ipHash).not.toBe(first.ipHash);
  });

  it("detects bots, drops monitors, skips missing env, and swallows errors", async () => {
    await trackPageView({ ...base, userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
    expect(mockRecordPageView.mock.calls[0][1]).toMatchObject({
      isBot: true,
      botName: "Googlebot",
      botCategory: "search",
      ipHash: null,
    });

    mockRecordPageView.mockClear();
    mockGetDb.mockClear();
    for (const ua of ["Uptime-Kuma/2.3.2", "uptime-kuma/9.0", "UptimeRobot/2.0"]) {
      await trackPageView({ ...base, path: "/2026/09/a", userAgent: ua, ip: "127.0.0.1" });
    }
    expect(mockGetDb).not.toHaveBeenCalled();

    vi.stubEnv("WORKER_URL", "");
    await trackPageView(base);
    vi.stubEnv("WORKER_URL", "https://w.test");
    vi.stubEnv("WORKER_SECRET", "");
    await trackPageView(base);
    expect(mockRecordPageView).not.toHaveBeenCalled();

    vi.stubEnv("WORKER_SECRET", "s");
    mockRecordPageView.mockRejectedValueOnce(new Error("DB down"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(trackPageView(base)).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalledOnce();
  });

  it("resolvePostId skips non-article paths, caches hits/misses, and degrades on error", async () => {
    const db = { firstOrNull: mockFirstOrNull } as never;
    for (const p of ["/", "/category/tech", "/tag/ai", "/page/2", "/2024/06/a/extra"]) {
      expect(await resolvePostId(db, p)).toBeNull();
    }
    expect(mockFirstOrNull).not.toHaveBeenCalled();

    mockFirstOrNull.mockResolvedValueOnce({ id: "post-abc" });
    expect(await resolvePostId(db, "/2024/06/my-article/")).toBe("post-abc");
    expect(await resolvePostId(db, "/2024/07/my-article")).toBe("post-abc");
    expect(mockFirstOrNull).toHaveBeenCalledTimes(1);

    mockFirstOrNull.mockResolvedValueOnce(null);
    expect(await resolvePostId(db, "/2024/06/missing")).toBeNull();
    expect(await resolvePostId(db, "/2024/07/missing")).toBeNull();
    expect(mockFirstOrNull).toHaveBeenCalledTimes(2);

    mockFirstOrNull.mockRejectedValueOnce(new Error("DB timeout"));
    expect(await resolvePostId(db, "/2024/01/err")).toBeNull();
  });
});
