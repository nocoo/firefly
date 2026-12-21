"use client";

import { forwardRef, useEffect, useRef } from "react";
import Link from "next/link";
import { ChevronsDown, ChevronsUp, FileUser, Globe, Mail, Search } from "@nocoo/basalt/icons";
import { Facebook, Github, Linkedin } from "@/components/icons/brand";
import type { MonthlyArchive } from "@/data/entities/post";
import type { SocialLink } from "@/data/settings";
import type { Category, Tag } from "@/models/types";
import { isImageUrl, type WechatSettings } from "@/models/wechat";

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function WechatIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.973c0-3.129-2.985-5.698-6.662-6.048zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.982.976.976 0 0 1-.969-.982c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.982.976.976 0 0 1-.969-.982c0-.542.434-.982.969-.982z" />
    </svg>
  );
}

const BRAND_ICONS: Record<
  string,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  x: XIcon,
  facebook: Facebook,
  linkedin: Linkedin,
  email: Mail,
  github: Github,
  resume: FileUser,
};

function buildArchiveEntries(archives: MonthlyArchive[]) {
  const cutoffYear = new Date().getFullYear() - 1;
  const entries: { slug: string; label: string; count: number }[] = [];
  const olderByYear = new Map<number, number>();
  for (const a of archives) {
    if (a.year >= cutoffYear) {
      entries.push({
        slug: `${a.year}-${String(a.month).padStart(2, "0")}`,
        label: `${a.year} 年 ${a.month} 月`,
        count: a.count,
      });
    } else {
      olderByYear.set(a.year, (olderByYear.get(a.year) ?? 0) + a.count);
    }
  }
  for (const [year, count] of [...olderByYear.entries()].sort((a, b) => b[0] - a[0])) {
    entries.push({ slug: String(year), label: `${year} 年`, count });
  }
  return entries;
}

const renderArchiveList = (entries: { slug: string; label: string; count: number }[]) => (
  <ul className="blog-sidebar-list">
    {entries.map((entry) => (
      <li key={entry.slug}>
        <Link href={`/archive/${entry.slug}`} prefetch={false}>
          <span>{entry.label}</span>
          <span className="blog-sidebar-count">{entry.count}</span>
        </Link>
      </li>
    ))}
  </ul>
);

interface BlogSidebarProps {
  categories: Category[];
  tags: Tag[];
  archives: MonthlyArchive[];
  socialLinks: SocialLink[];
  wechat: WechatSettings;
  drawerOpen?: boolean;
  isMobile?: boolean;
}

export const BlogSidebar = forwardRef<HTMLElement, BlogSidebarProps>(function BlogSidebar(
  { categories, tags, archives, socialLinks, wechat, drawerOpen = false, isMobile = false },
  ref,
) {
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "/" && e.code !== "Slash") || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, []);

  const inert = isMobile && !drawerOpen;
  const modalProps =
    isMobile && drawerOpen ? { role: "dialog" as const, "aria-modal": true as const } : {};
  const maxTagCount = Math.max(...tags.map((t) => t.post_count ?? 0), 1);
  const archiveEntries = buildArchiveEntries(archives);
  const showWechat = Boolean(
    wechat.wechatName && wechat.wechatQrImageUrl && isImageUrl(wechat.wechatQrImageUrl),
  );

  return (
    <aside
      ref={ref}
      id="blog-sidebar"
      className={`blog-sidebar blog-sidebar-desktop${drawerOpen ? " blog-sidebar-open" : ""}`}
      aria-label="Site navigation"
      aria-hidden={inert ? true : undefined}
      inert={inert || undefined}
      tabIndex={-1}
      {...modalProps}
    >
      <form action="/search" method="get" className="blog-search">
        <Search className="blog-search-icon" strokeWidth={1.5} />
        <input
          ref={searchRef}
          name="q"
          type="search"
          aria-label="搜索文章"
          placeholder="搜索..."
          className="blog-search-input"
        />
        <kbd className="blog-search-kbd">/</kbd>
      </form>

      {categories.length > 0 && (
        <nav className="blog-sidebar-section">
          <h3 className="journal-eyebrow">
            <span aria-hidden="true" />
            分类
          </h3>
          <ul className="blog-sidebar-list">
            {categories.map((cat) => (
              <li key={cat.id}>
                <Link href={`/category/${cat.slug}`} prefetch={false}>
                  <span>{cat.name}</span>
                  <span className="blog-sidebar-count">{cat.post_count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="journal-connect">
        {socialLinks.length > 0 && (
          <nav aria-label="社交媒体">
            <h3 className="journal-eyebrow">
              <span aria-hidden="true" />
              社交媒体
            </h3>
            <ul className="journal-social-list">
              {socialLinks.map(({ name, url, brand }) => {
                const label = name || brand;
                const Icon = BRAND_ICONS[brand] ?? Globe;
                const href =
                  brand === "email" && !url.startsWith("mailto:") ? `mailto:${url}` : url;
                const isEmail = href.startsWith("mailto:");
                return (
                  <li key={url}>
                    <a
                      href={href}
                      target={isEmail ? undefined : "_blank"}
                      rel={isEmail ? undefined : "noopener noreferrer"}
                      className="blog-social-link"
                      data-brand={brand}
                      title={label}
                    >
                      <span className="journal-social-symbol" aria-hidden="true">
                        <Icon className="blog-social-icon" strokeWidth={1.5} />
                      </span>
                      <span className="sr-only">{label}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        {showWechat && (
          <section className="journal-wechat" aria-label={`微信公众号 ${wechat.wechatName}`}>
            <figure className="journal-wechat-card">
              <div className="journal-wechat-mark">
                <img
                  className="journal-wechat-qr"
                  src={wechat.wechatQrImageUrl}
                  width={180}
                  height={180}
                  alt={`微信公众号「${wechat.wechatName}」二维码`}
                />
                {wechat.wechatAvatarUrl && isImageUrl(wechat.wechatAvatarUrl) && (
                  <span className="journal-wechat-seal" aria-hidden="true">
                    <img src={wechat.wechatAvatarUrl} width={72} height={72} alt="" />
                  </span>
                )}
              </div>
              <figcaption className="journal-wechat-name">
                <WechatIcon className="journal-wechat-icon" />
                {wechat.wechatName}
              </figcaption>
            </figure>
          </section>
        )}
      </div>

      {tags.length > 0 && (
        <nav className="blog-sidebar-section">
          <h3 className="journal-eyebrow">
            <span aria-hidden="true" />
            标签
          </h3>
          <div className="blog-tag-cloud">
            {tags.map((tag) => (
              <Link
                key={tag.id}
                href={`/tag/${tag.slug}`}
                prefetch={false}
                style={{ fontSize: `${0.8125 + ((tag.post_count ?? 0) / maxTagCount) * 0.5625}em` }}
              >
                {tag.name}
              </Link>
            ))}
          </div>
        </nav>
      )}

      {archiveEntries.length > 0 && (
        <nav className="blog-sidebar-section" aria-labelledby="blog-archive-heading">
          <h3 id="blog-archive-heading" className="journal-eyebrow">
            <span aria-hidden="true" />
            归档
          </h3>
          {renderArchiveList(archiveEntries.slice(0, 12))}
          {archiveEntries.length > 12 && (
            <details className="blog-archive-more">
              <summary>
                <span className="blog-archive-expand">
                  展开
                  <ChevronsDown aria-hidden="true" strokeWidth={1.5} />
                </span>
                <span className="blog-archive-collapse">
                  收起
                  <ChevronsUp aria-hidden="true" strokeWidth={1.5} />
                </span>
              </summary>
              {renderArchiveList(archiveEntries.slice(12))}
            </details>
          )}
        </nav>
      )}
    </aside>
  );
});
