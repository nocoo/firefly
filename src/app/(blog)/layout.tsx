import { connection } from "next/server";
import type { Metadata, Viewport } from "next";
import { getDb } from "@/lib/db";
import {
  listCategories,
  listTags,
  listMonthlyArchives,
  getSiteSettings,
} from "@/data/public-content";
import { BlogLayoutClient } from "@/components/blog/blog-layout-client";
import { BlogFooter } from "@/components/blog/blog-footer";
import { JournalThemeColor } from "@/components/theme-color";
import { TraksAnalytics } from "@/components/blog/traks-analytics";
import "./journal.css";

export const metadata: Metadata = {
  icons: {
    icon: "/journal-icon.svg",
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0f0e9" },
    { media: "(prefers-color-scheme: dark)", color: "#1e2824" },
  ],
};

export default async function BlogLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const db = getDb();
  const [categories, tags, archives, settings] = await Promise.all([
    listCategories(db),
    listTags(db),
    listMonthlyArchives(db),
    getSiteSettings(db),
  ]);

  return (
    <div className="blog-shell journal-theme">
      <TraksAnalytics />
      <JournalThemeColor />
      <a href="#main" className="journal-skip-link">
        跳到正文
      </a>
      <BlogLayoutClient
        categories={categories.filter((c) => c.post_count > 0)}
        tags={tags.filter((t) => t.post_count > 0)}
        archives={archives}
        siteName={settings.siteName}
        socialLinks={settings.socialLinks}
        wechat={{
          wechatName: settings.wechatName,
          wechatQrImageUrl: settings.wechatQrImageUrl,
          wechatAvatarUrl: settings.wechatAvatarUrl,
        }}
      >
        {children}
      </BlogLayoutClient>
      <BlogFooter siteName={settings.siteName} />
    </div>
  );
}
