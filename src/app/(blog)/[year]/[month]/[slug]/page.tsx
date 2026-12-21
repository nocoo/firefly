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
  loadSiteIdentity,
} from "@/data/public-content";
import { isAdminSession } from "@/lib/auth";
import { buildCommentTree } from "@/data/entities/comment";
import { extractToc } from "@/models/markdown";
import { Calendar, Folder, Clock, SquarePen, User } from "@/components/icons/basalt";
import { buildPageMeta, formatDateISO, extractYearMonth, postPath, SITE_URL } from "@/lib/seo";
import { blogPostingJsonLd, breadcrumbJsonLd } from "@/lib/jsonld";
import { Comments } from "@/components/blog/comments";
import { PodcastPlayerSection } from "@/components/blog/podcast-player-section";
import { ArticleNav } from "@/components/blog/article-nav";
import { RelatedPosts } from "@/components/blog/related-posts";
import { getPostAuthor, getPostAuthorForMeta } from "@/lib/ai-agent/author";
import { PostArticle, formatPostDate, postDateIso } from "../../../_article";
import { JsonLd } from "../../../_list";

const getCachedPost = cache((slug: string) => getPostBySlug(getDb(), slug));
type Props = { params: Promise<{ year: string; month: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getCachedPost((await params).slug);
  if (!post) return { title: "Not Found" };

  const db = getDb();
  const [tags, { identity }] = await Promise.all([getPostTags(db, post.id), loadSiteIdentity(db)]);
  return buildPageMeta(
    {
      title: post.title,
      description: post.excerpt ?? "",
      path: postPath(post.slug, post.published_at),
      image:
        post.featured_image ??
        `/api/og?title=${encodeURIComponent(post.title)}&subtitle=${encodeURIComponent(identity.siteName)}`,
      type: "article",
      publishedTime: post.published_at ? formatDateISO(post.published_at) : undefined,
      modifiedTime: formatDateISO(post.updated_at),
      keywords: tags.map((t) => t.name),
      authorOverride: getPostAuthorForMeta(post, SITE_URL),
    },
    identity,
  );
}

export default async function PostPage({ params }: Props) {
  const { year, month, slug } = await params;
  const db = getDb();
  const post = await getCachedPost(slug);
  if (!post) notFound();
  if (post.published_at) {
    const expected = extractYearMonth(post.published_at);
    if (year !== expected.year || month !== expected.month) notFound();
  }

  const [tags, { settings, identity }, isAdmin, adjacent] = await Promise.all([
    getPostTags(db, post.id),
    loadSiteIdentity(db),
    isAdminSession(),
    post.published_at
      ? getAdjacentPosts(db, post.published_at, post.id)
      : Promise.resolve({ prev: null, next: null }),
  ]);

  const author = getPostAuthor(post);
  const excludeSlugs = [adjacent.prev?.slug, adjacent.next?.slug].filter((s): s is string =>
    Boolean(s),
  );
  const relatedPosts = await getRelatedPosts(db, post.id, post.category_id, excludeSlugs, 4);
  const breadcrumbs = [
    { name: "首页", href: "/" },
    ...(post.category_name && post.category_slug
      ? [{ name: post.category_name, href: `/category/${post.category_slug}` }]
      : []),
    { name: post.title, href: postPath(post.slug, post.published_at) },
  ];
  const isNonOwner =
    author.type === "agent" ||
    (Boolean(author.id) &&
      Boolean(settings.defaultHumanId) &&
      author.id !== settings.defaultHumanId);

  return (
    <>
      <JsonLd
        html={blogPostingJsonLd(
          post,
          identity,
          tags.map((t) => t.name),
          isNonOwner ? { name: author.name } : undefined,
        )}
      />
      <JsonLd html={breadcrumbJsonLd(breadcrumbs)} />
      <PostArticle
        post={post}
        tags={tags}
        linkTags
        toc={extractToc(post.content)}
        codeBlockActions
        podcastPlayer={
          post.podcast_url ? <PodcastPlayerSection podcastUrl={post.podcast_url} /> : undefined
        }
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
                <time dateTime={postDateIso(post.published_at)}>
                  {formatPostDate(post.published_at)}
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
      />
      {settings.commentsEnabled && !!post.comment_enabled && (
        <Suspense>
          <CommentsSection postId={post.id} isAdmin={isAdmin} />
        </Suspense>
      )}
      <RelatedPosts posts={relatedPosts} />
      <ArticleNav
        prevHref={adjacent.prev ? postPath(adjacent.prev.slug, adjacent.prev.published_at) : null}
        prevTitle={adjacent.prev?.title ?? null}
        nextHref={adjacent.next ? postPath(adjacent.next.slug, adjacent.next.published_at) : null}
        nextTitle={adjacent.next?.title ?? null}
      />
    </>
  );
}

async function CommentsSection({ postId, isAdmin }: { postId: string; isAdmin: boolean }) {
  const comments = await listCommentsByPost(getDb(), postId);
  return <Comments comments={buildCommentTree(comments)} postId={postId} isAdmin={isAdmin} />;
}
