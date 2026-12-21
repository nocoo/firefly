import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listMonthlyArchives, loadSiteIdentity } from "@/data/public-content";
import { ListPageHeader } from "@/components/blog/list-page-header";
import { ArchiveHeatmap } from "@/components/blog/archive-heatmap";
import { EmptyState } from "@/components/empty-state";
import { buildPageMeta } from "@/lib/seo";
import { Archive } from "@/components/icons/basalt";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const db = getDb();
  const { identity } = await loadSiteIdentity(db);
  return buildPageMeta(
    { title: "归档", description: "按月查看所有已发布文章。", path: "/archive" },
    identity,
  );
}

export default async function ArchiveIndexPage() {
  await connection();
  const db = getDb();
  const archives = await listMonthlyArchives(db);
  const total = archives.reduce((s, a) => s + a.count, 0);

  return (
    <>
      <ListPageHeader title="归档" description={`共 ${total} 篇文章`} />
      {archives.length === 0 ? (
        <EmptyState
          icon={Archive}
          message="尚未发布任何文章。"
          action={{ label: "返回首页", href: "/" }}
        />
      ) : (
        <ArchiveHeatmap archives={archives} />
      )}
    </>
  );
}
