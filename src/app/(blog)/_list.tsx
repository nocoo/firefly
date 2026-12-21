import type { ComponentProps, ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { getDb } from "@/lib/db";
import { listPosts, getSiteSettings, loadSiteIdentity } from "@/data/public-content";
import type { ListPostsOptions } from "@/data/entities/post";
import type { PostWithAgent } from "@/models/types";
import { PostCard } from "@/components/blog/post-card";
import { Pagination } from "@/components/blog/pagination";
import { ListOriginTracker } from "@/components/blog/list-origin-tracker";
import { EmptyState } from "@/components/empty-state";
import { getPostAuthor } from "@/lib/ai-agent/author";
import { SITE_URL, buildPageMeta, postPath } from "@/lib/seo";
import { collectionPageJsonLd } from "@/lib/jsonld";

export function JsonLd({ html }: { html: string }) {
  return (
    <script
      type="application/ld+json"
      // eslint-disable-next-line react/no-danger -- JSON-LD serialized by jsonld helper
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export const parsePageParam = (s: string) => {
  const n = parseInt(s, 10);
  return Number.isNaN(n) || n < 2 ? null : n;
};

export const parseOptionalPageRest = (rest?: string[]) =>
  !rest?.length ? 1 : rest.length === 2 && rest[0] === "page" ? parsePageParam(rest[1]) : null;

export const pagedPath = (basePath: string, page: number) =>
  page === 1 ? basePath : `${basePath === "/" ? "" : basePath}/page/${page}`;

export const pagedTitle = (title: string, page: number) =>
  page === 1 ? title : `${title} – Page ${page}`;

export async function buildPagedMeta(
  db: ReturnType<typeof getDb>,
  opts: { title: string; description: string; path: string },
): Promise<Metadata> {
  return buildPageMeta(opts, (await loadSiteIdentity(db)).identity);
}

export async function loadPagedPosts(
  db: ReturnType<typeof getDb>,
  page: number,
  filters: Omit<ListPostsOptions, "status" | "page" | "pageSize"> = {},
) {
  const settings = await getSiteSettings(db);
  const { posts, total } = await listPosts(db, {
    ...filters,
    status: "published",
    page,
    pageSize: settings.postsPerPage,
  });
  if (page > 1 && page > Math.ceil(total / settings.postsPerPage)) notFound();
  return { settings, posts, total };
}

interface PostListViewProps {
  posts: PostWithAgent[];
  total: number;
  page: number;
  postsPerPage: number;
  basePath: string;
  jsonLdName: string;
  jsonLdPath?: string;
  extraJsonLd?: string;
  header: ReactNode;
  beforeList?: ReactNode;
  sectionClassName?: string;
  sectionLabel?: string;
  emptyIcon: ComponentProps<typeof EmptyState>["icon"];
  emptyMessage: string;
  emptyAction?: { label: string; href: string };
}

export function PostListView(p: PostListViewProps) {
  const collectionJsonLd = collectionPageJsonLd(
    p.jsonLdName,
    p.jsonLdPath ?? pagedPath(p.basePath, p.page),
    p.posts.map((post) => ({
      url: `${SITE_URL}${postPath(post.slug, post.published_at)}`,
      name: post.title,
    })),
  );

  return (
    <>
      <ListOriginTracker />
      {p.extraJsonLd && <JsonLd html={p.extraJsonLd} />}
      <JsonLd html={collectionJsonLd} />
      {p.header}
      {p.beforeList}
      <section className={p.sectionClassName} aria-label={p.sectionLabel}>
        {p.posts.length === 0 ? (
          <EmptyState
            icon={p.emptyIcon}
            message={p.emptyMessage}
            {...(p.emptyAction && { action: p.emptyAction })}
          />
        ) : (
          p.posts.map((post, i) => (
            <PostCard
              key={post.id}
              post={post}
              author={getPostAuthor(post)}
              priority={i === 0 && !!post.featured_image}
            />
          ))
        )}
      </section>
      <Pagination
        currentPage={p.page}
        totalPages={Math.ceil(p.total / p.postsPerPage)}
        basePath={p.basePath}
      />
    </>
  );
}
