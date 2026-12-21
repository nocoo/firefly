"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clock, FileText, Menu, Moon, PanelLeft, Search, Sun, X } from "@nocoo/basalt/icons";
import { useTheme } from "next-themes";
import { JournalBrand } from "./journal-brand";

interface SidebarToggleProps {
  open: boolean;
  onToggle: () => void;
  buttonRef?: RefObject<HTMLButtonElement | null>;
}

const isDev = process.env.NODE_ENV === "development";
const SURFACES = [
  ["play", "主页", isDev ? "https://lizheng-me.dev.hexly.ai/zh/" : "https://lizheng.me/zh/"],
  ["blog", "博客", "/"],
  ["resume", "简历", isDev ? "https://lizheng-dev.dev.hexly.ai/zh/" : "https://lizheng.dev/zh/"],
  ["portfolio", "作品集", isDev ? "https://index.dev.hexly.ai/" : "https://hexly.ai/"],
] as const;

const VIEW_ITEMS = [
  ["posts", "/", FileText, "文章"],
  ["archive", "/archive", Clock, "归档"],
  ["search", "/search", Search, "搜索"],
] as const;

export function JournalHeader({
  siteName,
  headerRef,
  sidebarToggle,
  mainInert = false,
  onMenuOpen,
}: {
  siteName: string;
  headerRef?: RefObject<HTMLElement | null>;
  sidebarToggle?: SidebarToggleProps;
  mainInert?: boolean;
  onMenuOpen?: () => void;
}) {
  const pathname = usePathname() ?? "/";
  const { resolvedTheme, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [trackedPath, setTrackedPath] = useState(pathname);
  const localHeaderRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  if (trackedPath !== pathname) {
    setTrackedPath(pathname);
    if (menuOpen) setMenuOpen(false);
  }
  if (sidebarToggle?.open && menuOpen) setMenuOpen(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!(e.target instanceof Node && localHeaderRef.current?.contains(e.target)))
        setMenuOpen(false);
    };
    const desktop = window.matchMedia("(min-width: 1001px)");
    const onResize = () => desktop.matches && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    desktop.addEventListener("change", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      desktop.removeEventListener("change", onResize);
    };
  }, [menuOpen]);

  const activeView = pathname.startsWith("/archive")
    ? "archive"
    : pathname.startsWith("/search")
      ? "search"
      : "posts";
  const sidebarLabel = sidebarToggle?.open ? "关闭侧边栏" : "打开侧边栏";
  const isDark = resolvedTheme === "dark";
  const themeLabel = isDark ? "主题：深色；切换为浅色" : "主题：浅色；切换为深色";

  return (
    <header
      ref={(node) => {
        localHeaderRef.current = node;
        if (headerRef) headerRef.current = node;
      }}
      className="blog-topbar"
    >
      <div className="blog-topbar-bar">
        <div className="blog-topbar-inner">
          <div className="journal-topbar-lead">
            {sidebarToggle && (
              <button
                ref={sidebarToggle.buttonRef}
                type="button"
                className="journal-icon-toggle blog-sidebar-toggle"
                aria-label={sidebarLabel}
                title={sidebarLabel}
                aria-expanded={sidebarToggle.open}
                aria-controls="blog-sidebar"
                onClick={sidebarToggle.onToggle}
              >
                {sidebarToggle.open ? (
                  <X className="icon" strokeWidth={1.6} aria-hidden="true" />
                ) : (
                  <PanelLeft className="icon" strokeWidth={1.6} aria-hidden="true" />
                )}
              </button>
            )}
            <div className="journal-topbar-brand" inert={mainInert || undefined}>
              <JournalBrand siteName={siteName} />
            </div>
          </div>

          <div
            className="site-header-nav-backdrop"
            data-open={menuOpen ? "true" : "false"}
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
          />
          <div
            id="mobile-nav-drawer"
            className="site-header-nav-drawer"
            data-open={menuOpen ? "true" : "false"}
            inert={mainInert || undefined}
          >
            <nav className="journal-view-links" aria-label="主要导航">
              {VIEW_ITEMS.map(([id, href, Icon, label]) => (
                <Link
                  key={id}
                  href={href}
                  prefetch={false}
                  aria-current={activeView === id ? "page" : undefined}
                  title={label}
                  onClick={() => setMenuOpen(false)}
                >
                  <Icon className="icon" strokeWidth={1.6} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              ))}
            </nav>
            <nav className="journal-surfaces" aria-label="访问面" inert={mainInert || undefined}>
              {SURFACES.map(([id, name, href]) =>
                id === "blog" ? (
                  <Link
                    key={id}
                    href={href}
                    prefetch={false}
                    data-surface-link={id}
                    aria-current="true"
                    lang="zh-CN"
                    onClick={() => setMenuOpen(false)}
                  >
                    {name}
                  </Link>
                ) : (
                  <a key={id} href={href} data-surface-link={id} lang="zh-CN">
                    {name}
                  </a>
                ),
              )}
            </nav>
          </div>

          <div className="blog-topbar-end" inert={mainInert || undefined}>
            <button
              type="button"
              className="journal-icon-toggle journal-theme-toggle"
              aria-label={themeLabel}
              title={themeLabel}
              suppressHydrationWarning
              onClick={() => setTheme(isDark ? "light" : "dark")}
            >
              <Sun className="theme-sun" strokeWidth={1.6} aria-hidden="true" />
              <Moon className="theme-moon" strokeWidth={1.6} aria-hidden="true" />
            </button>
            <button
              ref={menuButtonRef}
              type="button"
              className="journal-icon-toggle journal-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="导航菜单"
              title="导航菜单"
              onClick={() =>
                setMenuOpen((prev) => {
                  if (!prev) onMenuOpen?.();
                  return !prev;
                })
              }
            >
              <Menu className="icon menu-icon-bars" strokeWidth={1.6} aria-hidden="true" />
              <X className="icon menu-icon-close" strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
