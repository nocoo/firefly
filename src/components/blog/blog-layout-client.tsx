"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { MonthlyArchive } from "@/data/entities/post";
import type { SocialLink } from "@/data/settings";
import { useIsMobile } from "@/hooks/use-mobile";
import type { Category, Tag } from "@/models/types";
import type { WechatSettings } from "@/models/wechat";
import { BlogSidebar } from "./blog-sidebar";
import { JournalHeader } from "./journal-header";

const FOCUSABLE_SEL =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

export function BlogLayoutClient({
  categories,
  tags,
  archives,
  siteName,
  socialLinks,
  wechat,
  children,
}: {
  categories: Category[];
  tags: Tag[];
  archives: MonthlyArchive[];
  siteName: string;
  socialLinks: SocialLink[];
  wechat: WechatSettings;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isPostDetail = Boolean(
    pathname && (/^\/\d{4}\/\d{2}\/[^/]+$/.test(pathname) || pathname.startsWith("/preview/")),
  );
  const isMobile = useIsMobile();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [trackedPath, setTrackedPath] = useState(pathname);
  if (trackedPath !== pathname) {
    setTrackedPath(pathname);
    if (drawerOpen) setDrawerOpen(false);
  }
  if (!isMobile && drawerOpen) setDrawerOpen(false);

  const mainRef = useRef<HTMLElement>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const sidebar = sidebarRef.current;
    const inerted: Array<[HTMLElement, boolean, string | null]> = [];

    if (sidebar) {
      const skip = new Set<Node | null>([
        mainRef.current,
        sidebar,
        backdropRef.current,
        headerRef.current,
      ]);
      const ancestors = new Set<Node>();
      for (let n: Node | null = sidebar; n; n = n.parentNode) ancestors.add(n);
      const walk = (parent: HTMLElement) => {
        for (const el of Array.from(parent.children)) {
          if (!(el instanceof HTMLElement) || skip.has(el)) continue;
          if (ancestors.has(el)) {
            walk(el);
            continue;
          }
          inerted.push([el, el.inert, el.getAttribute("aria-hidden")]);
          el.inert = true;
          el.setAttribute("aria-hidden", "true");
        }
      };
      walk(document.body);
    }

    (sidebar?.querySelector<HTMLElement>(FOCUSABLE_SEL) ?? sidebar)?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        return setDrawerOpen(false);
      }
      if (e.key !== "Tab" || !sidebar) return;
      const items = Array.from(sidebar.querySelectorAll<HTMLElement>(FOCUSABLE_SEL)).filter((el) =>
        el.checkVisibility({ visibilityProperty: true }),
      );
      if (items.length === 0) {
        e.preventDefault();
        return sidebar.focus({ preventScroll: true });
      }
      const [first, last] = [items[0], items[items.length - 1]];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || !sidebar.contains(active))) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!e.shiftKey && (active === last || !sidebar.contains(active))) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    const toggle = toggleRef.current;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      for (const [el, prevInert, prevAria] of inerted) {
        el.inert = prevInert;
        if (prevAria === null) el.removeAttribute("aria-hidden");
        else el.setAttribute("aria-hidden", prevAria);
      }
      if (sidebar?.contains(document.activeElement)) {
        (toggle ?? prevFocused)?.focus({ preventScroll: true });
      } else if (prevFocused && document.contains(prevFocused)) {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, [drawerOpen]);

  const mainInert = isMobile && drawerOpen;

  return (
    <>
      <JournalHeader
        siteName={siteName}
        headerRef={headerRef}
        mainInert={mainInert}
        sidebarToggle={{
          open: drawerOpen,
          onToggle: () => setDrawerOpen((v) => !v),
          buttonRef: toggleRef,
        }}
        onMenuOpen={() => setDrawerOpen(false)}
      />
      <div className="page-wrapper">
        <div className="blog-max-width">
          {drawerOpen && (
            <div
              ref={backdropRef}
              className="blog-sidebar-backdrop"
              aria-hidden="true"
              onClick={() => setDrawerOpen(false)}
            />
          )}
          <BlogSidebar
            ref={sidebarRef}
            categories={categories}
            tags={tags}
            archives={archives}
            socialLinks={socialLinks}
            wechat={wechat}
            drawerOpen={drawerOpen}
            isMobile={isMobile}
          />
          <main
            ref={mainRef}
            id="main"
            className="blog-main"
            inert={mainInert || undefined}
            aria-hidden={mainInert ? true : undefined}
          >
            <div className={`blog-main-inner${isPostDetail ? " blog-main-inner-post" : ""}`}>
              {children}
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
