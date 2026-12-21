import type { ReactNode } from "react";
import Link from "next/link";
import type { PostWithAgent } from "@/models/types";
import { renderMarkdown, type TocEntry } from "@/models/markdown";
import { formatDateDisplay } from "@/lib/seo";
import { ArticleBody } from "@/components/blog/article-body";
import { ArticleToc } from "@/components/blog/article-toc";
import { FeaturedImage } from "@/components/blog/featured-image";
import { ReferenceCard } from "@/components/blog/reference-card";
import { ContentImageLightbox } from "@/components/blog/content-image-lightbox";
import { CodeBlockActions } from "@/components/blog/code-block-actions";

export const formatPostDate = (ts: number | null | undefined) =>
  ts ? formatDateDisplay(ts) : "草稿";
export const postDateIso = (ts: number | null | undefined) =>
  ts ? new Date(ts * 1000).toISOString() : undefined;

interface PostArticleProps {
  post: PostWithAgent;
  tags: { id: string; name: string; slug: string }[];
  header: ReactNode;
  linkTags?: boolean;
  podcastPlayer?: ReactNode;
  toc?: TocEntry[];
  codeBlockActions?: boolean;
}

export function PostArticle({
  post,
  tags,
  header,
  linkTags = false,
  podcastPlayer,
  toc,
  codeBlockActions = false,
}: PostArticleProps) {
  const html = renderMarkdown(post.content, {
    optimizeImages: process.env.NODE_ENV === "production",
    postTitle: post.title,
  });

  const body = (
    <ArticleBody
      html={html}
      header={header}
      podcastPlayer={podcastPlayer}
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
              {tags.map((tag) =>
                linkTags ? (
                  <Link key={tag.id} href={`/tag/${tag.slug}`} className="blog-tag-pill">
                    {tag.name}
                  </Link>
                ) : (
                  <span key={tag.id} className="blog-tag-pill">
                    {tag.name}
                  </span>
                ),
              )}
            </div>
          </div>
        ) : undefined
      }
    />
  );

  return (
    <>
      {toc ? (
        <div className="journal-article-layout flex gap-8">
          <div className="flex-1 min-w-0">{body}</div>
          <ArticleToc entries={toc} />
        </div>
      ) : (
        body
      )}
      <ContentImageLightbox />
      {codeBlockActions && <CodeBlockActions />}
    </>
  );
}
