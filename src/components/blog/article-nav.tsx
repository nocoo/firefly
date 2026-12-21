"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getListOrigin } from "@/components/blog/list-origin-tracker";

interface BackLink {
  href: string;
  label: string;
}

const BACK_DEFAULT: BackLink = { href: "/", label: "← 返回所有文章" };
const noop = () => () => undefined;
let prevOrigin: string | null | undefined;
let cachedBack: BackLink = BACK_DEFAULT;

function resolveBackLink(path: string | null): BackLink {
  if (!path) return BACK_DEFAULT;
  if (path.startsWith("/category/")) return { href: path, label: "← 返回分类" };
  if (path.startsWith("/tag/")) return { href: path, label: "← 返回标签" };
  if (path.startsWith("/archive/")) return { href: path, label: "← 返回归档" };
  if (path.startsWith("/page/")) return { href: path, label: "← 返回所有文章" };
  return BACK_DEFAULT;
}

function getBackLinkSnapshot(): BackLink {
  const origin = getListOrigin();
  if (origin !== prevOrigin) {
    prevOrigin = origin;
    cachedBack = resolveBackLink(origin);
  }
  return cachedBack;
}

function AdjacentLink({
  href,
  title,
  direction,
}: {
  href: string | null;
  title: string | null;
  direction: "prev" | "next";
}) {
  const isPrev = direction === "prev";
  const label = isPrev ? (
    <>
      ← 上一篇{" "}
      <kbd className="blog-kbd hidden sm:inline" aria-hidden="true">
        J
      </kbd>
    </>
  ) : (
    <>
      下一篇{" "}
      <kbd className="blog-kbd hidden sm:inline" aria-hidden="true">
        K
      </kbd>{" "}
      →
    </>
  );

  if (!href) return <span className="text-blog-text/30">{label}</span>;

  return (
    <Link
      href={href}
      prefetch={false}
      className={`article-nav-link text-blog-text transition-colors hover:text-blog-accent${isPrev ? "" : " article-nav-link-next"}`}
      title={title ?? undefined}
    >
      <span className="article-nav-dir">{label}</span>
      {title ? <span className="article-nav-title">{title}</span> : null}
    </Link>
  );
}

export function ArticleNav({
  prevHref,
  prevTitle,
  nextHref,
  nextTitle,
}: {
  prevHref: string | null;
  prevTitle: string | null;
  nextHref: string | null;
  nextTitle: string | null;
}) {
  const router = useRouter();
  const back = useSyncExternalStore(noop, getBackLinkSnapshot, () => BACK_DEFAULT);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target =
        e.key === "ArrowLeft" || e.key === "j"
          ? prevHref
          : e.key === "ArrowRight" || e.key === "k"
            ? nextHref
            : e.key === "h"
              ? back.href
              : null;
      if (!target) return;
      e.preventDefault();
      router.push(target);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [prevHref, nextHref, back.href, router]);

  return (
    <nav className="article-nav mt-10 border-t border-blog-separator pt-6" aria-label="文章导航">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href={back.href}
          prefetch={false}
          className="text-sm text-blog-text transition-colors hover:text-blog-accent"
        >
          {back.label}{" "}
          <kbd className="blog-kbd hidden sm:inline" aria-hidden="true">
            H
          </kbd>
        </Link>
        <div className="article-nav-adjacent flex flex-wrap items-center gap-4 text-sm">
          <AdjacentLink href={prevHref} title={prevTitle} direction="prev" />
          <AdjacentLink href={nextHref} title={nextTitle} direction="next" />
        </div>
      </div>
    </nav>
  );
}
