// ---------------------------------------------------------------------------
// JSON-LD structured data generators
// ---------------------------------------------------------------------------

import type { PostWithCategory } from "@/models/types";
import type { SiteIdentity } from "./seo";
import { SITE_URL, PERSON_ENTITY_ID, postPath, formatDateISO, HTML_LANG } from "./seo";

function resolveSiteUrl(path: string): string {
  return path === "/" || path === "" ? SITE_URL : `${SITE_URL}${path}`;
}

function siteOwnerPerson(site: SiteIdentity) {
  return {
    "@type": "Person" as const,
    "@id": site.authorId ?? PERSON_ENTITY_ID,
    name: site.siteAuthor,
    url: SITE_URL,
    ...(site.sameAs?.length ? { sameAs: site.sameAs } : {}),
  };
}

// ---------------------------------------------------------------------------
// WebSite (home page)
// ---------------------------------------------------------------------------

export function websiteJsonLd(site: SiteIdentity): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: site.siteName,
    url: SITE_URL,
    description: site.siteDescription,
    inLanguage: HTML_LANG,
    author: siteOwnerPerson(site),
  });
}

// ---------------------------------------------------------------------------
// BlogPosting (post detail)
// ---------------------------------------------------------------------------

export interface BlogPostingAuthor {
  name: string;
  url?: string;
}

export function blogPostingJsonLd(
  post: PostWithCategory,
  site: SiteIdentity,
  tagNames?: string[],
  authorOverride?: BlogPostingAuthor,
): string {
  const url = `${SITE_URL}${postPath(post.slug, post.published_at)}`;
  const authorNode = authorOverride
    ? {
        "@type": "Person",
        name: authorOverride.name,
        ...(authorOverride.url ? { url: authorOverride.url } : {}),
      }
    : siteOwnerPerson(site);

  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    url,
    datePublished: post.published_at
      ? formatDateISO(post.published_at)
      : formatDateISO(post.created_at),
    dateModified: formatDateISO(post.updated_at),
    description: post.excerpt ?? "",
    inLanguage: HTML_LANG,
    ...(post.featured_image ? { image: post.featured_image } : {}),
    author: authorNode,
    publisher: siteOwnerPerson(site),
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    ...(post.reading_time ? { timeRequired: `PT${post.reading_time}M` } : {}),
    ...(post.category_name ? { articleSection: post.category_name } : {}),
    ...(tagNames?.length ? { keywords: tagNames.join(", ") } : {}),
  });
}

// ---------------------------------------------------------------------------
// BreadcrumbList
// ---------------------------------------------------------------------------

export interface BreadcrumbItem {
  name: string;
  href: string;
}

export function breadcrumbJsonLd(items: BreadcrumbItem[]): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: resolveSiteUrl(item.href),
    })),
  });
}

// ---------------------------------------------------------------------------
// CollectionPage + ItemList (listing pages: category, tag, archive, home)
// ---------------------------------------------------------------------------

export interface CollectionItem {
  url: string;
  name: string;
}

export function collectionPageJsonLd(name: string, path: string, items: CollectionItem[]): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    url: resolveSiteUrl(path),
    inLanguage: HTML_LANG,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((item, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: item.url,
        name: item.name,
      })),
    },
  });
}
