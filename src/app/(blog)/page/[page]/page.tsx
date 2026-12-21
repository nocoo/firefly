import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { loadSiteIdentity } from "@/data/public-content";
import { buildPageMeta } from "@/lib/seo";
import { ListPageHeader } from "@/components/blog/list-page-header";
import { FileText } from "@/components/icons/basalt";
import { PostListView, loadPagedPosts, parsePageParam } from "../../_list";

type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = parsePageParam((await params).page);
  if (!page) return { title: "Not Found" };
  const { identity } = await loadSiteIdentity(getDb());
  return buildPageMeta(
    {
      title: `Page ${page}`,
      description: `${identity.siteDescription} — Page ${page}`,
      path: `/page/${page}`,
    },
    identity,
  );
}

export default async function HomePaged({ params }: Props) {
  const page = parsePageParam((await params).page);
  if (!page) notFound();
  const { settings, posts, total } = await loadPagedPosts(getDb(), page);

  return (
    <PostListView
      posts={posts}
      total={total}
      page={page}
      postsPerPage={settings.postsPerPage}
      basePath="/"
      jsonLdName={`${settings.siteName} – Page ${page}`}
      header={<ListPageHeader title={`文章 · 第 ${page} 页`} description={`共 ${total} 篇文章`} />}
      sectionLabel="文章列表"
      emptyIcon={FileText}
      emptyMessage="暂无文章。"
    />
  );
}
