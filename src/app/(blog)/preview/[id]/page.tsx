import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getPostById, getPostTags } from "@/data/entities/post";
import { PostArticle, formatPostDate, postDateIso } from "../../_article";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const db = getDb();
  const post = await getPostById(db, (await params).id);
  if (!post) notFound();

  const tags = await getPostTags(db, post.id);

  return (
    <>
      <div className="mb-6 rounded-widget border border-yellow-300 bg-yellow-50 px-4 py-2 text-sm text-yellow-800 dark:border-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-300">
        Preview Mode — This post is <strong>{post.status}</strong>.{" "}
        <Link href={`/admin/posts/${post.id}/edit`} className="underline hover:no-underline">
          Edit
        </Link>
      </div>

      <PostArticle
        post={post}
        tags={tags}
        header={
          <header>
            <h1 className="text-2xl font-bold leading-tight text-blog-text md:text-3xl">
              {post.title}
            </h1>
            <div className="blog-byline">
              <time dateTime={postDateIso(post.published_at)}>
                {formatPostDate(post.published_at)}
              </time>
              {post.category_name && <> · {post.category_name}</>}
              {post.reading_time && <> · {`${post.reading_time} 分钟阅读`}</>}
            </div>
          </header>
        }
      />
    </>
  );
}
