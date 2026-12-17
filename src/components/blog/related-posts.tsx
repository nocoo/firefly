import Link from "next/link";
import type { RelatedPost } from "@/data/entities/post-types";
import { formatDate, postPath } from "@/lib/seo";

interface RelatedPostsProps {
  posts: readonly RelatedPost[];
}

export function RelatedPosts({ posts }: RelatedPostsProps) {
  if (posts.length === 0) return null;

  return (
    <section className="related-posts" aria-label="相关文章">
      <h2 className="journal-eyebrow">
        <span aria-hidden="true" />
        相关文章
      </h2>
      <ul className="related-posts-list">
        {posts.map((post) => (
          <li key={post.id}>
            <Link href={postPath(post.slug, post.published_at)} prefetch={false}>
              <span className="related-posts-title">{post.title}</span>
              <time
                className="related-posts-date"
                dateTime={new Date(post.published_at * 1000).toISOString()}
              >
                {formatDate(post.published_at)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
