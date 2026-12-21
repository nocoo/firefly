import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listPosts, getSiteSettings, loadSiteIdentity } from "@/data/public-content";
import { buildHomeMeta } from "@/lib/seo";
import { websiteJsonLd } from "@/lib/jsonld";
import { FileText } from "@/components/icons/basalt";
import { JournalIntro } from "@/components/blog/journal-intro";
import homeSocial from "@/lib/home-social.json";
import { PostListView } from "./_list";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const db = getDb();
  return buildHomeMeta(await getSiteSettings(db));
}

export default async function Home() {
  await connection();
  const db = getDb();
  const { settings, identity } = await loadSiteIdentity(db);
  const { posts, total } = await listPosts(db, {
    status: "published",
    page: 1,
    pageSize: settings.postsPerPage,
  });

  return (
    <PostListView
      posts={posts}
      total={total}
      page={1}
      postsPerPage={settings.postsPerPage}
      basePath="/"
      jsonLdName={settings.siteName}
      jsonLdPath="/"
      extraJsonLd={websiteJsonLd({ ...identity, siteDescription: homeSocial.description })}
      header={
        <JournalIntro siteName={settings.siteName} tagline={settings.siteTagline} total={total} />
      }
      sectionClassName="journal-posts"
      sectionLabel="最近文章"
      emptyIcon={FileText}
      emptyMessage="暂无文章。"
    />
  );
}
