import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import {
  _testHelpers,
  getSiteSettings,
  invalidateSettingsCache,
  updateDefaultHumanId,
  updateSiteLogoVersion,
  updateSiteSettings,
} from "./settings";

const { parseRow, parseSocialLinks, DEFAULTS } = _testHelpers;

const sampleRow = {
  id: 1,
  posts_per_page: 10,
  comments_enabled: 0,
  font_style: "pingfang",
  site_logo_version: null as string | null,
  site_name: "My Blog",
  site_tagline: "",
  site_description: "",
  default_human_id: null as string | null,
  author_email: "",
  twitter_handle: "",
  social_links: "[]",
  wechat_name: "Test",
  wechat_qr_image_url: "/qr.png",
  wechat_avatar_url: "/av.png",
  updated_at: 1700000000,
};

describe("settings data layer", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
    invalidateSettingsCache();
  });

  it("parseRow handles valid values, fallbacks, and nullish columns", () => {
    expect(parseRow(sampleRow)).toMatchObject({
      postsPerPage: 10,
      commentsEnabled: false,
      fontStyle: "pingfang",
      siteName: "My Blog",
    });
    expect(
      parseRow({
        ...sampleRow,
        posts_per_page: -5,
        comments_enabled: 1,
        font_style: "unknown",
        site_name: "",
        site_logo_version: "v1",
        site_tagline: null as any,
        site_description: null as any,
        default_human_id: "h-1",
        author_email: null as any,
        twitter_handle: null as any,
      }),
    ).toMatchObject({
      postsPerPage: 10,
      commentsEnabled: true,
      fontStyle: "pingfang",
      siteLogoVersion: "v1",
      siteName: "My Blog",
      siteTagline: "",
      siteDescription: "",
      defaultHumanId: "h-1",
      authorEmail: "",
      twitterHandle: "",
    });
  });

  it.each([
    [
      '[{"name":"X","url":"https://x.com","brand":"x"}]',
      [{ name: "X", url: "https://x.com", brand: "x" }],
    ],
    [
      '[{"name":123},"bad",null,{"name":"G","url":"u","brand":"g"}]',
      [{ name: "G", url: "u", brand: "g" }],
    ],
    ['{"not":"array"}', []],
    ["broken", []],
  ])("parseSocialLinks(%j)", (raw, expected) => {
    expect(parseSocialLinks(raw)).toEqual(expected);
  });

  it("getSiteSettings caches, supports useCache=false, invalidates, and returns DEFAULTS on null", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleRow);
    await getSiteSettings(db);
    await getSiteSettings(db);
    expect(db.firstOrNull).toHaveBeenCalledOnce();

    vi.mocked(db.firstOrNull).mockResolvedValue({ ...sampleRow, site_name: "New" });
    expect((await getSiteSettings(db, false)).siteName).toBe("New");
    expect(db.firstOrNull).toHaveBeenCalledTimes(2);

    invalidateSettingsCache();
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(null);
    expect(await getSiteSettings(db)).toEqual(DEFAULTS);
  });

  it("updateSiteSettings normalizes bounds, booleans, JSON, lengths, and skips empty input", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 0 });
    vi.mocked(db.firstOrNull).mockResolvedValue(sampleRow);

    await updateSiteSettings(db, {});
    expect(db.execute).not.toHaveBeenCalled();

    const links = [{ name: "GH", url: "https://gh.com", brand: "github" }];
    await updateSiteSettings(db, {
      postsPerPage: 999,
      commentsEnabled: true,
      fontStyle: "serif",
      siteName: "n".repeat(300),
      siteTagline: "t".repeat(600),
      siteDescription: "d".repeat(1200),
      authorEmail: "e".repeat(300),
      twitterHandle: "h".repeat(80),
      socialLinks: links,
      wechatName: "W",
      wechatQrImageUrl: "/q.png",
      wechatAvatarUrl: "/a.png",
    });
    const [sql, params] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("updated_at = unixepoch()");
    expect(params).toEqual([
      100,
      1,
      "serif",
      "n".repeat(255),
      "t".repeat(500),
      "d".repeat(1000),
      "e".repeat(255),
      "h".repeat(50),
      JSON.stringify(links),
      "W",
      "/q.png",
      "/a.png",
    ]);

    vi.mocked(db.execute).mockClear();
    await updateSiteSettings(db, { postsPerPage: 0, commentsEnabled: false });
    expect(vi.mocked(db.execute).mock.calls[0][1]).toEqual([1, 0]);
  });

  it("updates site logo version and default human id (throwing if human missing)", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 0 });
    vi.mocked(db.firstOrNull).mockResolvedValue({ ...sampleRow, site_logo_version: "v2" });
    expect((await updateSiteLogoVersion(db, "v2")).siteLogoVersion).toBe("v2");
    expect(vi.mocked(db.execute).mock.calls[0][1]).toEqual(["v2"]);

    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce({ id: "h-2" })
      .mockResolvedValueOnce({ ...sampleRow, default_human_id: "h-2" });
    expect((await updateDefaultHumanId(db, "h-2")).defaultHumanId).toBe("h-2");

    vi.mocked(db.firstOrNull).mockResolvedValueOnce(null);
    await expect(updateDefaultHumanId(db, "missing")).rejects.toThrow("Default human not found");
  });
});
