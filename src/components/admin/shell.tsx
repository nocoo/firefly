"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ContentIsland, SidebarDrawer, SidebarProvider, ThemeToggle } from "@nocoo/basalt";
import { AppHeader, AppHeaderMenuButton, ProjectLinks } from "@nocoo/basalt/components/app-header";
import { AppMain, AppShell, AppSkipLink } from "@nocoo/basalt/components/app-shell";
import { Toaster } from "@nocoo/basalt/components/toast";
import { LinkProvider } from "@nocoo/basalt/providers/link";
import { CommandPalette, CommandPaletteProvider } from "@/components/admin/command-palette";
import { AdminSidebar } from "@/components/admin/sidebar";
import { useIsMobile, useIsTablet } from "@/hooks/use-mobile";

const PAGE_TITLES: Record<string, string> = {
  "/admin": "概览",
  "/admin/posts": "文章",
  "/admin/categories": "分类",
  "/admin/tags": "标签",
  "/admin/media": "媒体库",
  "/admin/site-identity": "站点身份",
  "/admin/authors": "作者",
  "/admin/settings": "设置",
  "/admin/ai-settings": "AI 设置",
  "/admin/ai-agents": "AI 代理",
  "/admin/mcp": "MCP 令牌",
  "/admin/backup": "备份",
  "/admin/system": "系统监控",
};

const NESTED_SECTIONS = [
  {
    prefix: "/admin/posts/",
    label: "文章",
    href: "/admin/posts",
    create: "新建文章",
    edit: "编辑文章",
  },
  {
    prefix: "/admin/authors/",
    label: "作者",
    href: "/admin/authors",
    create: "创建作者",
    edit: "编辑作者",
  },
  {
    prefix: "/admin/ai-agents/",
    label: "AI 代理",
    href: "/admin/ai-agents",
    create: "创建代理",
    edit: "编辑代理",
  },
] as const;

function resolvePageMeta(pathname: string) {
  const nested = NESTED_SECTIONS.find((s) => pathname.startsWith(s.prefix));
  const breadcrumbs =
    pathname === "/admin"
      ? []
      : nested
        ? [
            { label: "概览", href: "/admin" },
            { label: nested.label, href: nested.href },
          ]
        : [{ label: "概览", href: "/admin" }];
  const title = nested
    ? pathname === `${nested.prefix}new`
      ? nested.create
      : nested.edit
    : (PAGE_TITLES[pathname] ??
      Object.entries(PAGE_TITLES).find(([k]) => k !== "/admin" && pathname.startsWith(k))?.[1] ??
      "管理");
  return { breadcrumbs, title };
}

interface AdminShellProps {
  user: {
    name?: string | null | undefined;
    email?: string | null | undefined;
    image?: string | null | undefined;
  };
  children: React.ReactNode;
}

export function AdminShell({ user, children }: AdminShellProps) {
  const isMobile = useIsMobile();
  const isTablet = useIsTablet();
  const [collapsed, setCollapsed] = useState(isTablet);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileSheetId = useId();

  const wasTablet = useRef(isTablet);
  useEffect(() => {
    if (isTablet && !wasTablet.current) setCollapsed(true);
    wasTablet.current = isTablet;
  }, [isTablet]);

  const prevPathname = useRef(pathname);
  useEffect(() => {
    if (prevPathname.current !== pathname) {
      prevPathname.current = pathname;
      setMobileOpen(false);
    }
  }, [pathname]);

  const { breadcrumbs, title } = resolvePageMeta(pathname);

  return (
    <LinkProvider render={Link}>
      <CommandPaletteProvider>
        <AppShell>
          <AppSkipLink>跳至主要内容</AppSkipLink>

          {!isMobile ? (
            <SidebarProvider collapsed={collapsed} onCollapsedChange={setCollapsed}>
              <AdminSidebar user={user} />
            </SidebarProvider>
          ) : null}

          <SidebarDrawer
            id={mobileSheetId}
            open={mobileOpen}
            onOpenChange={setMobileOpen}
            returnFocusRef={mobileTriggerRef}
            title="导航"
            description="管理后台导航链接与操作"
          >
            <AdminSidebar
              resizable={false}
              user={user}
              onMobileDismiss={() => setMobileOpen(false)}
            />
          </SidebarDrawer>

          <AppMain>
            <AppHeader
              leading={
                isMobile ? (
                  <AppHeaderMenuButton
                    ref={mobileTriggerRef}
                    label="打开导航"
                    aria-controls={mobileSheetId}
                    onClick={() => setMobileOpen(true)}
                  />
                ) : null
              }
              breadcrumbsLabel="面包屑导航"
              breadcrumbs={breadcrumbs}
              title={title}
              titleAs="span"
              actions={
                <>
                  <ProjectLinks
                    github="nocoo/firefly"
                    hexly="firefly"
                    name="Firefly"
                    githubLabel="GitHub 仓库"
                    hexlyLabel="Firefly on hexly.ai"
                    newTabLabel="（在新标签页中打开）"
                  />
                  <ThemeToggle
                    labels={{
                      light: "切换主题：浅色模式",
                      dark: "切换主题：深色模式",
                      system: "切换主题：跟随系统",
                    }}
                  />
                </>
              }
            />

            <div className="flex min-h-0 flex-1 flex-col px-basalt-space-lg pb-basalt-space-lg md:px-basalt-layout-sm md:pb-basalt-layout-sm">
              <ContentIsland>{children}</ContentIsland>
            </div>
          </AppMain>

          <Toaster />
          <CommandPalette />
        </AppShell>
      </CommandPaletteProvider>
    </LinkProvider>
  );
}
