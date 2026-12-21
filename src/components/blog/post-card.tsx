import Image from "next/image";
import Link from "next/link";
import { FEATURED_IMAGE_SIZES } from "@/components/blog/featured-image";
import { ArrowRight, Calendar, User } from "@/components/icons/basalt";
import { sanitizeSnippet } from "@/lib/sanitize-snippet";
import { formatDateDisplay, postPath } from "@/lib/seo";
import type { PostWithAgent } from "@/models/types";

export interface PostCardAuthor {
  name: string;
  avatarUrl: string | null;
}

export function PostCard({
  post,
  author,
  priority,
  snippet,
}: {
  post: PostWithAgent;
  author?: PostCardAuthor;
  priority?: boolean;
  snippet?: string;
}) {
  const href = postPath(post.slug, post.published_at);
  const date = post.published_at ? formatDateDisplay(post.published_at) : "草稿";

  return (
    <article className="blog-entry">
      <h2 className="blog-entry-title text-lg font-semibold leading-snug tracking-tight md:text-xl">
        <Link
          href={href}
          prefetch={false}
          className="text-blog-text no-underline transition-colors hover:text-blog-accent"
        >
          {post.title}
        </Link>
      </h2>

      <div className="blog-byline">
        <span className="blog-byline-item">
          <Calendar className="blog-byline-icon" />
          <span>发布于</span>{" "}
          {post.published_at ? (
            <time dateTime={new Date(post.published_at * 1000).toISOString()}>{date}</time>
          ) : (
            <span>{date}</span>
          )}
        </span>
        {author && (
          <span className="blog-byline-item">
            {author.avatarUrl ? (
              <Image
                src={author.avatarUrl}
                alt={author.name}
                width={16}
                height={16}
                className="blog-byline-avatar"
              />
            ) : (
              <User className="blog-byline-icon" />
            )}
            <span>{author.name}</span>
          </span>
        )}
      </div>

      {post.featured_image && (
        <div className="blog-featured-image">
          <Link href={href} prefetch={false} className="absolute inset-0" aria-label={post.title}>
            <Image
              src={post.featured_image}
              alt={post.title}
              fill
              sizes={FEATURED_IMAGE_SIZES}
              priority={priority ?? false}
              {...(priority ? { fetchPriority: "high" as const } : {})}
            />
          </Link>
        </div>
      )}

      {snippet ? (
        <p
          className="blog-entry-excerpt mt-3 text-base leading-relaxed text-blog-text"
          // eslint-disable-next-line react/no-danger -- search snippet sanitized via sanitizeSnippet()
          dangerouslySetInnerHTML={{ __html: sanitizeSnippet(snippet) }}
        />
      ) : post.excerpt ? (
        <p className="blog-entry-excerpt mt-3 text-base leading-relaxed text-blog-text">
          {post.excerpt}
        </p>
      ) : null}

      {(snippet || post.excerpt) && (
        <Link
          href={href}
          prefetch={false}
          className="blog-read-more"
          aria-label={`继续阅读 — ${post.title}`}
        >
          继续阅读
          <ArrowRight className="ml-1 inline h-4 w-4" />
        </Link>
      )}
    </article>
  );
}
