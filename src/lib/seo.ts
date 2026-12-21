import type { Metadata } from "next";
import homeSocial from "./home-social.json";

export const SITE_URL = process.env.AUTH_URL ?? "http://localhost:3000";
export const OG_LOCALE = "zh_CN";
export const HTML_LANG = "zh-CN";
export const PERSON_ENTITY_ID = "https://lizheng.me/#person";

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

export function twitterAccountMeta(handle: string) {
  const account = handle.trim().replace(/^@+/, "");
  return account ? { site: `@${account}`, creator: `@${account}` } : {};
}

export const rssAlternateTypes = (siteName: string) => ({
  "application/rss+xml": [{ url: "/feed.xml", title: `${siteName} RSS` }],
});

export function buildHomeMeta(site: Pick<SiteIdentity, "siteName" | "twitterHandle">): Metadata {
  const title = `${site.siteName} — ${homeSocial.heading}：${homeSocial.topics}`;
  const image = { ...homeSocial.image, url: new URL(homeSocial.image.url, SITE_URL).href };
  return {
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
  authorOverride?: { name: string; url: string } | undefined;
}

export function buildPageMeta(input: PageMetaInput, site: SiteIdentity): Metadata {
  const url = `${SITE_URL}${input.path}`;
  const ogType = input.type ?? "website";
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

export const formatDate = (epoch: number): string =>
  new Date(epoch * 1000).toISOString().split("T")[0];

export const formatDateDisplay = (epoch: number): string =>
  new Date(epoch * 1000).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

export const formatDateISO = (epoch: number): string => new Date(epoch * 1000).toISOString();

export function extractYearMonth(epoch: number): { year: string; month: string } {
  const d = new Date(epoch * 1000);
  return {
    year: d.getUTCFullYear().toString(),
    month: (d.getUTCMonth() + 1).toString().padStart(2, "0"),
  };
}

export function postPath(slug: string, publishedAt: number | null): string {
  if (!publishedAt) return `/${slug}`;
  const { year, month } = extractYearMonth(publishedAt);
  return `/${year}/${month}/${slug}`;
}
