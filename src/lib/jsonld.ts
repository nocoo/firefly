import type { PostWithCategory } from "@/models/types";
import {
  formatDateISO,
  HTML_LANG,
  PERSON_ENTITY_ID,
  postPath,
  SITE_URL,
  type SiteIdentity,
} from "./seo";

const resolveSiteUrl = (path: string) =>
  path === "/" || path === "" ? SITE_URL : `${SITE_URL}${path}`;

const siteOwnerPerson = (site: SiteIdentity) => ({
  "@type": "Person" as const,
  "@id": site.authorId ?? PERSON_ENTITY_ID,
  name: site.siteAuthor,
  url: SITE_URL,
  ...(site.sameAs?.length ? { sameAs: site.sameAs } : {}),
});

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
  const author = authorOverride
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
    datePublished: formatDateISO(post.published_at ?? post.created_at),
    dateModified: formatDateISO(post.updated_at),
    description: post.excerpt ?? "",
    inLanguage: HTML_LANG,
    ...(post.featured_image ? { image: post.featured_image } : {}),
    author,
    publisher: siteOwnerPerson(site),
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    ...(post.reading_time ? { timeRequired: `PT${post.reading_time}M` } : {}),
    ...(post.category_name ? { articleSection: post.category_name } : {}),
    ...(tagNames?.length ? { keywords: tagNames.join(", ") } : {}),
  });
}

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
