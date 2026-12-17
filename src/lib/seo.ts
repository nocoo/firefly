// ---------------------------------------------------------------------------
// SEO helpers — meta tag and structured data generation
// ---------------------------------------------------------------------------

import type { Metadata } from "next";
import homeSocial from "./home-social.json";

/**
 * Site URL — read from AUTH_URL env var (deployment-level config).
 * This is the only site identity value that stays as an env var rather
 * than in the DB, because it must be available at build/start time.
 */
export const SITE_URL = process.env.AUTH_URL ?? "http://localhost:3000";

/** OpenGraph locale (underscore format). */
export const OG_LOCALE = "zh_CN";

/** BCP 47 language tag (hyphen format). */
export const HTML_LANG = "zh-CN";

/** Cross-site canonical Person entity @id shared with lizheng.me / hexly.ai / his.fm. */
export const PERSON_ENTITY_ID = "https://lizheng.me/#person";

/**
 * Subset of SiteSettings needed by SEO helpers.
 * Avoids circular dependency with data layer.
 */
export interface SiteIdentity {
  siteName: string;
  siteTagline: string;
  siteDescription: string;
  siteAuthor: string;
  authorEmail: string;
  twitterHandle: string;
  authorId?: string;
  sameAs?: string[];
}

export function toSiteIdentity(
  settings: {
    siteName: string;
    siteTagline: string;
    siteDescription: string;
    authorEmail: string;
    twitterHandle: string;
  },
  defaultHumanName: string,
): SiteIdentity {
  return {
    siteName: settings.siteName,
    siteTagline: settings.siteTagline,
    siteDescription: settings.siteDescription,
    siteAuthor: defaultHumanName,
    authorEmail: settings.authorEmail,
    twitterHandle: settings.twitterHandle,
  };
}

// ---------------------------------------------------------------------------
// Page metadata builder
// ---------------------------------------------------------------------------

/** Settings accept handles with or without @; card markup requires the prefix. */
export function twitterAccountMeta(handle: string) {
  const account = handle.trim().replace(/^@+/, "");
  return account ? { site: `@${account}`, creator: `@${account}` } : {};
}

/** RSS alternate metadata entry shared across root layout and page metadata. */
export function rssAlternateTypes(siteName: string) {
  return {
    "application/rss+xml": [{ url: "/feed.xml", title: `${siteName} RSS` }],
  };
}

/** Homepage copy and artwork are curated together; articles use buildPageMeta. */
export function buildHomeMeta(site: Pick<SiteIdentity, "siteName" | "twitterHandle">): Metadata {
  const title = `${site.siteName} — ${homeSocial.heading}：${homeSocial.topics}`;
  const image = {
    ...homeSocial.image,
    url: new URL(homeSocial.image.url, SITE_URL).href,
  };
  return {
    // Absolute so the root layout template does not append "| siteName".
    title: { absolute: title },
    description: homeSocial.description,
    alternates: {
      canonical: SITE_URL,
      languages: { [HTML_LANG]: SITE_URL },
      types: rssAlternateTypes(site.siteName),
    },
    openGraph: {
      title,
      description: homeSocial.description,
      url: SITE_URL,
      siteName: site.siteName,
      locale: OG_LOCALE,
      type: "website",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      ...twitterAccountMeta(site.twitterHandle),
      title,
      description: homeSocial.description,
      images: [{ url: image.url, alt: image.alt }],
    },
  };
}

export interface PageMetaInput {
  title: string;
  description: string;
  path: string;
  image?: string | undefined;
  type?: "website" | "article" | undefined;
  publishedTime?: string | undefined;
  modifiedTime?: string | undefined;
  keywords?: string[] | undefined;
  /** Override the default site author (for AI agent posts). */
  authorOverride?: { name: string; url: string } | undefined;
}

export function buildPageMeta(input: PageMetaInput, site: SiteIdentity): Metadata {
  const url = `${SITE_URL}${input.path}`;
  const ogType = input.type ?? "website";

  // Use authorOverride if provided, otherwise fall back to site author
  const author = input.authorOverride ?? { name: site.siteAuthor, url: SITE_URL };

  return {
    title: input.title,
    description: input.description,
    authors: [author],
    ...(input.keywords?.length ? { keywords: input.keywords } : {}),
    alternates: {
      canonical: url,
      languages: { [HTML_LANG]: url },
      types: rssAlternateTypes(site.siteName),
    },
    openGraph: {
      title: input.title,
      description: input.description,
      url,
      siteName: site.siteName,
      locale: OG_LOCALE,
      type: ogType,
      ...(input.image ? { images: [{ url: input.image }] } : {}),
      ...(ogType === "article" && input.publishedTime
        ? {
            publishedTime: input.publishedTime,
            modifiedTime: input.modifiedTime,
            authors: [author.name],
          }
        : {}),
    },
    twitter: {
      card: input.image ? "summary_large_image" : "summary",
      ...twitterAccountMeta(site.twitterHandle),
      title: input.title,
      description: input.description,
      ...(input.image ? { images: [input.image] } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Date formatting
// ---------------------------------------------------------------------------

/**
 * Format a unix epoch timestamp to YYYY-MM-DD.
 */
export function formatDate(epoch: number): string {
  const d = new Date(epoch * 1000);
  return d.toISOString().split("T")[0];
}

/**
 * Format a unix epoch timestamp to a display string.
 * 中文格式："2026年3月22日"
 */
export function formatDateDisplay(epoch: number): string {
  const d = new Date(epoch * 1000);
  return d.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/**
 * Format a unix epoch to ISO 8601 string for structured data.
 */
export function formatDateISO(epoch: number): string {
  return new Date(epoch * 1000).toISOString();
}

/**
 * Extract UTC year and month for URL paths, matching SQL archive queries.
 * Returns { year: "2026", month: "03" }
 */
export function extractYearMonth(epoch: number): { year: string; month: string } {
  const d = new Date(epoch * 1000);
  return {
    year: d.getUTCFullYear().toString(),
    month: (d.getUTCMonth() + 1).toString().padStart(2, "0"),
  };
}

/**
 * Build the public URL path for a post.
 * /YYYY/MM/slug
 */
export function postPath(slug: string, publishedAt: number | null): string {
  if (!publishedAt) return `/${slug}`;
  const { year, month } = extractYearMonth(publishedAt);
  return `/${year}/${month}/${slug}`;
}
