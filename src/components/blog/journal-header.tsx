"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type RefObject, useEffect, useRef, useState } from "react";
import { JournalBrand } from "./journal-brand";
import { JournalSurfaces } from "./journal-surfaces";
import { JournalThemeToggle } from "./journal-theme-toggle";

type HeaderIconName = "panel-left" | "menu" | "close" | "file-text" | "clock" | "search";

function HeaderIcon({ name, className = "" }: { name: HeaderIconName; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "panel-left" ? (
        <>
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M9 3v18" />
        </>
      ) : name === "menu" ? (
        <path d="M4 7h16M4 12h16M4 17h16" />
      ) : name === "close" ? (
        <path d="m6 6 12 12M6 18 18 6" />
      ) : name === "file-text" ? (
        <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z M14 2v5a1 1 0 0 0 1 1h5 M10 9H8 M16 13H8 M16 17H8" />
      ) : name === "clock" ? (
        <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2" />
      ) : (
        <path d="m21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0" />
      )}
    </svg>
  );
}

interface SidebarToggleProps {
  open: boolean;
  onToggle: () => void;
  buttonRef?: RefObject<HTMLButtonElement | null>;
}

interface JournalHeaderProps {
  siteName: string;
  headerRef?: RefObject<HTMLElement | null>;
  sidebarToggle?: SidebarToggleProps;
  mainInert?: boolean;
  onMenuOpen?: () => void;
}

const VIEW_ITEMS: { id: string; href: string; icon: HeaderIconName; label: string }[] = [
  { id: "posts", href: "/", icon: "file-text", label: "文章" },
  { id: "archive", href: "/archive", icon: "clock", label: "归档" },
  { id: "search", href: "/search", icon: "search", label: "搜索" },
];

export function JournalHeader({
  siteName,
  headerRef,
  sidebarToggle,
  mainInert = false,
  onMenuOpen,
}: JournalHeaderProps) {
  const pathname = usePathname() ?? "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const [trackedPath, setTrackedPath] = useState(pathname);
  const localHeaderRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  if (trackedPath !== pathname) {
    setTrackedPath(pathname);
    if (menuOpen) setMenuOpen(false);
  }
  if (sidebarToggle?.open && menuOpen) {
    setMenuOpen(false);
  }

  const setHeaderNode = (node: HTMLElement | null) => {
    localHeaderRef.current = node;
    if (headerRef) headerRef.current = node;
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Node && localHeaderRef.current?.contains(e.target)) return;
      setMenuOpen(false);
    };
    const desktop = window.matchMedia("(min-width: 1001px)");
    const onResize = () => {
      if (desktop.matches) setMenuOpen(false);
    };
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

  const toggleMenu = () => {
    setMenuOpen((prev) => {
      const next = !prev;
      if (next) onMenuOpen?.();
      return next;
    });
  };

  const sidebarLabel = sidebarToggle?.open ? "关闭侧边栏" : "打开侧边栏";

  return (
    <header ref={setHeaderNode} className="blog-topbar">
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
                <HeaderIcon name={sidebarToggle.open ? "close" : "panel-left"} />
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
              {VIEW_ITEMS.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  prefetch={false}
                  aria-current={activeView === item.id ? "page" : undefined}
                  title={item.label}
                  onClick={() => setMenuOpen(false)}
                >
                  <HeaderIcon name={item.icon} />
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>
            <JournalSurfaces inert={mainInert} onSelect={() => setMenuOpen(false)} />
          </div>

          <div className="blog-topbar-end" inert={mainInert || undefined}>
            <JournalThemeToggle />
            <button
              ref={menuButtonRef}
              type="button"
              className="journal-icon-toggle journal-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="导航菜单"
              title="导航菜单"
              onClick={toggleMenu}
            >
              <HeaderIcon name="menu" className="menu-icon-bars" />
              <HeaderIcon name="close" className="menu-icon-close" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
