import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { listMonthlyArchives } from "@/data/public-content";
import { ListPageHeader } from "@/components/blog/list-page-header";
import { ArchiveHeatmap } from "@/components/blog/archive-heatmap";
import { Archive } from "@/components/icons/basalt";
import { parseArchivePeriod } from "../parse-archive-period";
import {
  PostListView,
  buildPagedMeta,
  loadPagedPosts,
  pagedPath,
  pagedTitle,
  parseOptionalPageRest,
} from "../../../_list";

type Props = { params: Promise<{ period: string; rest?: string[] }> };
const formatLabel = (p: { year: number; month?: number }) =>
  p.month ? `${p.year} 年 ${p.month} 月` : `${p.year} 年`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { period, rest } = await params;
  const page = parseOptionalPageRest(rest);
  const parsed = page ? parseArchivePeriod(period) : null;
  if (!page || !parsed) return { title: "Not Found" };
  const label = formatLabel(parsed);
  return buildPagedMeta(getDb(), {
    title: pagedTitle(label, page),
    description: label,
    path: pagedPath(`/archive/${period}`, page),
  });
}

export default async function ArchivePeriodPage({ params }: Props) {
  const { period, rest } = await params;
  const page = parseOptionalPageRest(rest);
  const parsed = page ? parseArchivePeriod(period) : null;
  if (!page || !parsed) notFound();

  const db = getDb();
  const [{ settings, posts, total }, archives] = await Promise.all([
    loadPagedPosts(db, page, { archiveYear: parsed.year, archiveMonth: parsed.month }),
    page === 1 && !parsed.month ? listMonthlyArchives(db) : Promise.resolve([]),
  ]);
  const label = formatLabel(parsed);

  return (
    <PostListView
      posts={posts}
      total={total}
      page={page}
      postsPerPage={settings.postsPerPage}
      basePath={`/archive/${period}`}
      jsonLdName={pagedTitle(label, page)}
      header={<ListPageHeader title={label} description={`${total} 篇文章`} />}
      beforeList={
        page === 1 && !parsed.month && archives.length > 0 ? (
          <ArchiveHeatmap archives={archives} year={parsed.year} />
        ) : undefined
      }
      emptyIcon={Archive}
      emptyMessage="该时期暂无文章。"
      emptyAction={{ label: "返回首页", href: "/" }}
    />
  );
}
