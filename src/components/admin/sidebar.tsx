"use client";

import type { MouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Link,
  Sidebar,
  SidebarAction,
  SidebarBrand,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarIconItem,
  SidebarItem,
  SidebarNav,
  SidebarSearch,
  SidebarToggle,
  SidebarUser,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@nocoo/basalt";
import { useSidebar } from "@nocoo/basalt/components/sidebar";
import {
  Activity,
  Bot,
  CloudUpload,
  ExternalLink,
  FileText,
  Fingerprint,
  FolderOpen,
  Image,
  KeyRound,
  LayoutDashboard,
  Settings,
  Tags,
  UserRound,
  Users,
} from "@nocoo/basalt/icons";
import { useCommandPalette } from "@/components/admin/command-palette";
import { APP_VERSION } from "@/lib/version";

type NavEntry = readonly [title: string, href: string, icon: React.ElementType];

const NAV_GROUPS: ReadonlyArray<readonly [string, ReadonlyArray<NavEntry>]> = [
  [
    "概览",
    [
      ["仪表盘", "/admin", LayoutDashboard],
      ["系统监控", "/admin/system", Activity],
    ],
  ],
  [
    "内容",
    [
      ["文章", "/admin/posts", FileText],
      ["分类", "/admin/categories", FolderOpen],
      ["标签", "/admin/tags", Tags],
      ["媒体库", "/admin/media", Image],
    ],
  ],
  [
    "作者",
    [
      ["作者", "/admin/authors", UserRound],
      ["AI 代理", "/admin/ai-agents", Users],
    ],
  ],
  [
    "系统",
    [
      ["通用设置", "/admin/settings", Settings],
      ["站点身份", "/admin/site-identity", Fingerprint],
      ["AI 设置", "/admin/ai-settings", Bot],
      ["MCP 令牌", "/admin/mcp", KeyRound],
      ["备份", "/admin/backup", CloudUpload],
    ],
  ],
];
const ALL_ITEMS = NAV_GROUPS.flatMap(([, items]) => items);

interface AdminSidebarProps {
  className?: string;
  resizable?: boolean;
  onMobileDismiss?: () => void;
  user: {
    name?: string | null | undefined;
    email?: string | null | undefined;
    image?: string | null | undefined;
  };
}

function AdminSidebarNav({
  pathname,
  onNavigate,
  onMobileDismiss,
}: {
  pathname: string;
  onNavigate: (href: string, event: MouseEvent<HTMLButtonElement>) => void;
  onMobileDismiss?: () => void;
}) {
  const { collapsed, peeking } = useSidebar();
  const { setOpen: openSearch } = useCommandPalette();
  const rail = collapsed && !peeking;

  const renderItem = ([title, href, Icon]: NavEntry) => {
    const active =
      href === "/admin"
        ? pathname === "/admin"
        : pathname === href || pathname.startsWith(`${href}/`);
    const shared = {
      active,
      "aria-label": title,
      onClick: (e: MouseEvent<HTMLButtonElement>) => onNavigate(href, e),
      onAuxClick: (e: MouseEvent<HTMLButtonElement>) => onNavigate(href, e),
    };
    if (rail) {
      return (
        <Tooltip key={href} delayDuration={0}>
          <TooltipTrigger asChild>
            <SidebarIconItem {...shared}>
              <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </SidebarIconItem>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {title}
          </TooltipContent>
        </Tooltip>
      );
    }
    return (
      <SidebarItem key={href} {...shared}>
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="flex-1 truncate text-left">{title}</span>
      </SidebarItem>
    );
  };

  return (
    <SidebarNav aria-label="管理导航">
      <SidebarSearch
        shortcut="⌘K"
        onClick={() => {
          onMobileDismiss?.();
          openSearch(true);
        }}
        aria-label={rail ? "搜索 (⌘K)" : undefined}
      >
        搜索
      </SidebarSearch>
      <SidebarAction
        variant="primary"
        className="my-basalt-space-lg"
        icon={<ExternalLink aria-hidden="true" />}
        onClick={() => window.open("/", "_blank", "noopener,noreferrer")}
      >
        访问站点
      </SidebarAction>
      {rail
        ? ALL_ITEMS.map(renderItem)
        : NAV_GROUPS.map(([label, items]) => (
            <SidebarGroup key={label} label={label}>
              {items.map(renderItem)}
            </SidebarGroup>
          ))}
    </SidebarNav>
  );
}

export function AdminSidebar({
  className,
  resizable = true,
  onMobileDismiss,
  user,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const navigate = (href: string, e: MouseEvent<HTMLButtonElement>) => {
    if (e.type === "auxclick" && e.button !== 1) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) {
      window.open(href, "_blank", "noopener,noreferrer");
    } else {
      router.push(href);
    }
  };

  const initials = (user.name ?? user.email ?? "A")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <TooltipProvider delayDuration={0}>
      <Sidebar className={className} resizable={resizable}>
        <SidebarHeader>
          <SidebarBrand
            logo={
              <Link href="/admin" aria-label="管理首页">
                <img src="/logo-80.png" alt="Firefly" width={24} height={24} />
              </Link>
            }
            name="Firefly"
            version={`v${APP_VERSION}`}
            action={
              onMobileDismiss ? (
                <SidebarToggle mode="dismiss" onDismiss={onMobileDismiss} dismissLabel="关闭导航" />
              ) : (
                <SidebarToggle expandLabel="展开侧边栏" collapseLabel="收起侧边栏" />
              )
            }
          />
        </SidebarHeader>
        <AdminSidebarNav
          pathname={pathname}
          onNavigate={navigate}
          {...(onMobileDismiss ? { onMobileDismiss } : {})}
        />
        <SidebarFooter>
          <SidebarUser
            avatar={
              <Avatar>
                {user.image && <AvatarImage src={user.image} alt={user.name ?? "用户"} />}
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
            }
            name={user.name ?? "管理员"}
            email={user.email}
            signOutLabel="退出登录"
            onSignOut={() => signOut({ callbackUrl: "/login" })}
          />
        </SidebarFooter>
      </Sidebar>
    </TooltipProvider>
  );
}
