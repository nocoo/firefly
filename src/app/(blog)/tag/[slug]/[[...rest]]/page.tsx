import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getTagBySlug } from "@/data/public-content";
import { ListPageHeader } from "@/components/blog/list-page-header";
import { Tag } from "@/components/icons/basalt";
import {
  PostListView,
  buildPagedMeta,
  loadPagedPosts,
  pagedPath,
  pagedTitle,
  parseOptionalPageRest,
} from "../../../_list";

type Props = { params: Promise<{ slug: string; rest?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, rest } = await params;
  const page = parseOptionalPageRest(rest);
  if (!page) return { title: "Not Found" };
  const db = getDb();
  const tag = await getTagBySlug(db, slug);
  if (!tag) return { title: "Not Found" };

  const meta = await buildPagedMeta(db, {
    title: pagedTitle(`#${tag.name}`, page),
    description: page === 1 ? `标签为 ${tag.name} 的文章` : `#${tag.name}`,
    path: pagedPath(`/tag/${page === 1 ? tag.slug : slug}`, page),
  });
  return page === 1 && tag.post_count < 3
    ? { ...meta, robots: { index: false, follow: true } }
    : meta;
}

export default async function TagPage({ params }: Props) {
  const { slug, rest } = await params;
  const page = parseOptionalPageRest(rest);
  if (!page) notFound();
  const db = getDb();
  const tag = await getTagBySlug(db, slug);
  if (!tag) notFound();
  const { settings, posts, total } = await loadPagedPosts(db, page, { tagId: tag.id });

  return (
    <PostListView
      posts={posts}
      total={total}
      page={page}
      postsPerPage={settings.postsPerPage}
      basePath={`/tag/${slug}`}
      jsonLdName={pagedTitle(`#${tag.name}`, page)}
      header={<ListPageHeader title={`#${tag.name}`} description={`${tag.post_count} 篇文章`} />}
      emptyIcon={Tag}
      emptyMessage="该标签下暂无文章。"
      emptyAction={{ label: "返回首页", href: "/" }}
    />
  );
}
