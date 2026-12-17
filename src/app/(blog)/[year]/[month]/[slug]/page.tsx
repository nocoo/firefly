import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";
import Link from "next/link";
import Image from "next/image";
import { getDb } from "@/lib/db";
import {
  getPostBySlug,
  getPostTags,
  getAdjacentPosts,
  getRelatedPosts,
  listCommentsByPost,
} from "@/data/public-content";
import { isAdminSession } from "@/lib/auth";
import { buildCommentTree } from "@/data/entities/comment";
import { FeaturedImage } from "@/components/blog/featured-image";
import { renderMarkdown, extractToc } from "@/models/markdown";
import { Calendar, Folder, Clock, SquarePen, User } from "@/components/icons/basalt";
import {
  buildPageMeta,
  formatDateDisplay,
  formatDateISO,
  extractYearMonth,
  postPath,
  SITE_URL,
} from "@/lib/seo";
import { loadSiteIdentity } from "@/lib/site-identity";
import { blogPostingJsonLd, breadcrumbJsonLd } from "@/lib/jsonld";
import { Comments } from "@/components/blog/comments";
import { ArticleBody } from "@/components/blog/article-body";
import { ContentImageLightbox } from "@/components/blog/content-image-lightbox";
import { ReferenceCard } from "@/components/blog/reference-card";
import { PodcastPlayerSection } from "@/components/blog/podcast-player-section";
import { ArticleNav } from "@/components/blog/article-nav";
import { RelatedPosts } from "@/components/blog/related-posts";
import { CodeBlockActions } from "@/components/blog/code-block-actions";
import { ArticleToc } from "@/components/blog/article-toc";
import { getPostAuthor, getPostAuthorForMeta } from "@/lib/ai-agent/author";

// Deduplicate getPostBySlug across generateMetadata + page component
// within the same request. React cache() is per-request in server components.
const getCachedPost = cache((slug: string) => {
  const db = getDb();
  return getPostBySlug(db, slug);
});

interface PostPageProps {
  params: Promise<{ year: string; month: string; slug: string }>;
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const db = getDb();
  const post = await getCachedPost(slug);

  if (!post) return { title: "Not Found" };

  const [tags, { identity }] = await Promise.all([getPostTags(db, post.id), loadSiteIdentity(db)]);

  // Resolve author (agent or site author) - now synchronous with JOINed data
  const authorMeta = getPostAuthorForMeta(post, SITE_URL);
  const path = postPath(post.slug, post.published_at);

  // OG image preference: post's featured_image first, then dynamically
  // generated /api/og card so every post has a usable share preview even
  // without a featured image set.
  const ogFallback = `/api/og?title=${encodeURIComponent(post.title)}&subtitle=${encodeURIComponent(identity.siteName)}`;
  const ogImage = post.featured_image ?? ogFallback;

  return buildPageMeta(
    {
      title: post.title,
      description: post.excerpt ?? "",
      path,
      image: ogImage,
      type: "article",
      publishedTime: post.published_at ? formatDateISO(post.published_at) : undefined,
      modifiedTime: formatDateISO(post.updated_at),
      keywords: tags.map((t) => t.name),
      // Only set authorOverride if it's an agent (different from site author)
      authorOverride: authorMeta,
    },
    identity,
  );
}

export default async function PostPage({ params }: PostPageProps) {
  const { year, month, slug } = await params;
  const db = getDb();
  const post = await getCachedPost(slug);

  if (!post) notFound();

  // Verify URL matches the post's actual date
  if (post.published_at) {
    const { year: expectedYear, month: expectedMonth } = extractYearMonth(post.published_at);
    if (year !== expectedYear || month !== expectedMonth) {
      notFound();
    }
  }

  const [tags, { settings, identity }, isAdmin, adjacent] = await Promise.all([
    getPostTags(db, post.id),
    loadSiteIdentity(db),
    isAdminSession(),
    post.published_at
      ? getAdjacentPosts(db, post.published_at, post.id)
      : Promise.resolve({ prev: null, next: null }),
  ]);
  const showComments = settings.commentsEnabled && !!post.comment_enabled;

  // Resolve author (agent or site owner) - now synchronous with JOINed data
  const author = getPostAuthor(post);

  const prevHref = adjacent.prev ? postPath(adjacent.prev.slug, adjacent.prev.published_at) : null;
  const nextHref = adjacent.next ? postPath(adjacent.next.slug, adjacent.next.published_at) : null;

  const excludeSlugs = [adjacent.prev?.slug, adjacent.next?.slug].filter((s): s is string =>
    Boolean(s),
  );
  const relatedPosts = await getRelatedPosts(db, post.id, post.category_id, excludeSlugs, 4);

  const html = renderMarkdown(post.content, {
    optimizeImages: process.env.NODE_ENV === "production",
    postTitle: post.title,
  });
  const toc = extractToc(post.content);
  const date = post.published_at ? formatDateDisplay(post.published_at) : "草稿";

  const breadcrumbs = [
    { name: "首页", href: "/" },
    ...(post.category_name && post.category_slug
      ? [{ name: post.category_name, href: `/category/${post.category_slug}` }]
      : []),
    { name: post.title, href: postPath(post.slug, post.published_at) },
  ];

  const tagNames = tags.map((tg) => tg.name);

  // Only override JSON-LD author for AI agents or guest human authors so the
  // site owner's posts emit the unified cross-site @id Person entity.
  const isNonOwnerAuthor =
    author.type === "agent" ||
    (Boolean(author.id) &&
      Boolean(settings.defaultHumanId) &&
      author.id !== settings.defaultHumanId);
  const jsonLdAuthor = isNonOwnerAuthor ? { name: author.name } : undefined;

  return (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD structured data serialized by jsonld helper
        dangerouslySetInnerHTML={{
          __html: blogPostingJsonLd(post, identity, tagNames, jsonLdAuthor),
        }}
      />
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD structured data serialized by jsonld helper
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(breadcrumbs) }}
      />

      <div className="journal-article-layout flex gap-8">
        <div className="flex-1 min-w-0">
          <ArticleBody
            html={html}
            header={
              <header className="journal-article-header">
                <p className="journal-eyebrow" lang="en">
                  <span /> THE JOURNAL / FIELD NOTES
                </p>
                <h1 className="text-2xl font-bold leading-tight text-blog-text md:text-3xl">
                  {post.title}
                </h1>
                <div className="blog-byline">
                  <span className="blog-byline-item">
                    {author.avatarUrl ? (
                      <Image
                        src={author.avatarUrl}
                        alt={author.name}
                        width={20}
                        height={20}
                        className="blog-byline-avatar"
                      />
                    ) : (
                      <User className="blog-byline-icon" strokeWidth={1.5} />
                    )}
                    <span>{author.name}</span>
                  </span>
                  <span className="blog-byline-item">
                    <Calendar className="blog-byline-icon" strokeWidth={1.5} />
                    <time
                      dateTime={
                        post.published_at
                          ? new Date(post.published_at * 1000).toISOString()
                          : undefined
                      }
                    >
                      {date}
                    </time>
                  </span>
                  {post.category_name && post.category_slug && (
                    <span className="blog-byline-item">
                      <Folder className="blog-byline-icon" strokeWidth={1.5} />
                      <Link href={`/category/${post.category_slug}`} prefetch={false}>
                        {post.category_name}
                      </Link>
                    </span>
                  )}
                  {post.reading_time && (
                    <span className="blog-byline-item">
                      <Clock className="blog-byline-icon" strokeWidth={1.5} />
                      {`${post.reading_time} 分钟阅读`}
                    </span>
                  )}
                  {isAdmin && (
                    <Link
                      href={`/admin/posts/${post.id}/edit`}
                      className="blog-byline-item blog-byline-edit"
                    >
                      <SquarePen className="blog-byline-icon" strokeWidth={1.5} />
                      编辑
                    </Link>
                  )}
                </div>
              </header>
            }
            podcastPlayer={
              post.podcast_url ? <PodcastPlayerSection podcastUrl={post.podcast_url} /> : undefined
            }
            featuredImage={
              post.featured_image ? (
                <FeaturedImage src={post.featured_image} alt={post.title} priority />
              ) : undefined
            }
            referenceCard={
              post.reference_url ? (
                <ReferenceCard
                  url={post.reference_url}
                  title={post.reference_title}
                  description={post.reference_description}
                  image={post.reference_image}
                />
              ) : undefined
            }
            footer={
              tags.length > 0 ? (
                <div className="mt-8">
                  <div className="blog-tag-pills">
                    {tags.map((tag) => (
                      <Link key={tag.id} href={`/tag/${tag.slug}`} className="blog-tag-pill">
                        {tag.name}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : undefined
            }
          />
        </div>
        <ArticleToc entries={toc} />
      </div>
      <ContentImageLightbox />
      <CodeBlockActions />

      {showComments && (
        <Suspense>
          <CommentsSection postId={post.id} isAdmin={isAdmin} />
        </Suspense>
      )}

      <RelatedPosts posts={relatedPosts} />

      <ArticleNav
        prevHref={prevHref}
        prevTitle={adjacent.prev?.title ?? null}
        nextHref={nextHref}
        nextTitle={adjacent.next?.title ?? null}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Async server component — loaded inside Suspense to keep article LCP fast
// ---------------------------------------------------------------------------

async function CommentsSection({ postId, isAdmin }: { postId: string; isAdmin: boolean }) {
  const db = getDb();
  const comments = await listCommentsByPost(db, postId);
  const tree = buildCommentTree(comments);
  return <Comments comments={tree} postId={postId} isAdmin={isAdmin} />;
}
