import { connection } from "next/server";
import "./(blog)/journal.css";
import { JournalHeader } from "@/components/blog/journal-header";
import { JournalThemeColor } from "@/components/blog/journal-theme-color";
import { NotFoundContent } from "@/components/blog/not-found-content";
import { getDb } from "@/lib/db";
import { getSiteSettings, listPosts } from "@/data/public-content";
import { BlogFooter } from "@/components/blog/blog-footer";

export default async function NotFound() {
  await connection();
  const db = getDb();
  const [settings, listing] = await Promise.all([
    getSiteSettings(db),
    listPosts(db, { status: "published", page: 1, pageSize: 5 }).catch(() => ({
      posts: [],
      total: 0,
    })),
  ]);

  return (
    <div className="blog-shell journal-theme">
      <JournalThemeColor />
      <JournalHeader siteName={settings.siteName} />
      <div className="page-wrapper">
        <main id="main" className="blog-main">
          <div className="blog-main-inner blog-main-inner-post">
            <NotFoundContent recent={listing.posts} />
          </div>
        </main>
      </div>
      <BlogFooter siteName={settings.siteName} />
    </div>
  );
}
