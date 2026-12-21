import { describe, expect, it, vi } from "bun:test";
import homeSocial from "./home-social.json";
import {
  buildHomeMeta,
  buildPageMeta,
  extractYearMonth,
  formatDate,
  formatDateDisplay,
  formatDateISO,
  HTML_LANG,
  OG_LOCALE,
  PERSON_ENTITY_ID,
  postPath,
  rssAlternateTypes,
  SITE_URL,
  type SiteIdentity,
  twitterAccountMeta,
} from "./seo";

const site: SiteIdentity = {
  siteName: "Test Blog",
  siteTagline: "Tagline",
  siteDescription: "Description",
  siteAuthor: "Test Author",
  authorEmail: "test@example.com",
  twitterHandle: "@test",
};

describe("seo", () => {
  it("builds homepage social metadata with constants and RSS alternate", () => {
    const meta = buildHomeMeta(site);
    const expectedTitle = `${site.siteName} — ${homeSocial.heading}：${homeSocial.topics}`;
    expect(meta.title).toEqual({ absolute: expectedTitle });
    expect(homeSocial.description.length).toBeGreaterThanOrEqual(60);
    expect(homeSocial.description.length).toBeLessThanOrEqual(110);
    expect(meta.openGraph).toMatchObject({
      title: expectedTitle,
      url: SITE_URL,
      type: "website",
      siteName: site.siteName,
      locale: OG_LOCALE,
      images: [{ url: new URL(homeSocial.image.url, SITE_URL).href, width: 1200, height: 630 }],
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: expectedTitle });
    expect(meta.alternates).toMatchObject({
      canonical: SITE_URL,
      types: rssAlternateTypes(site.siteName),
    });
    expect({ PERSON_ENTITY_ID, HTML_LANG, OG_LOCALE }).toEqual({
      PERSON_ENTITY_ID: "https://lizheng.me/#person",
      HTML_LANG: "zh-CN",
      OG_LOCALE: "zh_CN",
    });
  });

  it.each([
    ["zhengli", { site: "@zhengli", creator: "@zhengli" }],
    ["  @zhengli  ", { site: "@zhengli", creator: "@zhengli" }],
    ["", {}],
    ["@", {}],
  ])("twitterAccountMeta(%j)", (v, expected) => {
    expect(twitterAccountMeta(v)).toEqual(expected);
  });

  it("builds website and article page metadata without duplicating siteName", () => {
    const basic = buildPageMeta({ title: "Page 2", description: "Desc", path: "/page/2" }, site);
    expect(basic.title).toBe("Page 2");
    expect(basic.authors).toEqual([{ name: "Test Author", url: SITE_URL }]);
    expect(basic.alternates).toEqual({
      canonical: `${SITE_URL}/page/2`,
      languages: { "zh-CN": `${SITE_URL}/page/2` },
      types: rssAlternateTypes(site.siteName),
    });
    expect(basic.twitter).toMatchObject({ card: "summary", site: "@test", creator: "@test" });

    const agent = { name: "Claude Daily", url: `${SITE_URL}/agents/claude-daily` };
    const article = buildPageMeta(
      {
        title: "AI Post",
        description: "Desc",
        path: "/2026/09/article",
        type: "article",
        image: "https://images.example.com/cover.jpg",
        publishedTime: "2026-03-24T00:00:00.000Z",
        modifiedTime: "2026-03-24T12:00:00.000Z",
        keywords: ["react", "nextjs"],
        authorOverride: agent,
      },
      { ...site, twitterHandle: "" },
    );
    expect(article.keywords).toEqual(["react", "nextjs"]);
    expect(article.authors).toEqual([agent]);
    expect(article.openGraph).toMatchObject({
      type: "article",
      publishedTime: "2026-03-24T00:00:00.000Z",
      authors: ["Claude Daily"],
      images: [{ url: "https://images.example.com/cover.jpg" }],
    });
    expect(article.twitter).toMatchObject({ card: "summary_large_image" });
    expect((article.twitter as Record<string, unknown>).site).toBeUndefined();
  });

  it("formats dates and builds UTC postPath across timezones", () => {
    const epoch = Date.UTC(2026, 0, 15) / 1000;
    expect(formatDate(epoch)).toBe("2026-01-15");
    expect(formatDateDisplay(epoch)).toBe("2026年1月15日");
    expect(formatDateISO(epoch)).toBe("2026-01-15T00:00:00.000Z");
    expect(extractYearMonth(epoch)).toEqual({ year: "2026", month: "01" });
    expect(extractYearMonth(Date.UTC(2026, 9, 5) / 1000)).toEqual({ year: "2026", month: "10" });
    expect(postPath("hello", null)).toBe("/hello");
    expect(postPath("hello", 0)).toBe("/hello");

    for (const tz of ["Asia/Shanghai", "America/Los_Angeles"]) {
      const year = vi.spyOn(Date.prototype, "getFullYear").mockReturnValue(2027);
      const month = vi.spyOn(Date.prototype, "getMonth").mockReturnValue(0);
      vi.stubEnv("TZ", tz);
      try {
        expect(postPath("hello", Date.parse("2026-03-31T23:30:00Z") / 1000)).toBe("/2026/03/hello");
        expect(postPath("hello", Date.parse("2026-01-01T00:30:00Z") / 1000)).toBe("/2026/01/hello");
        expect(year).not.toHaveBeenCalled();
        expect(month).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllEnvs();
        year.mockRestore();
        month.mockRestore();
      }
    }
  });
});
