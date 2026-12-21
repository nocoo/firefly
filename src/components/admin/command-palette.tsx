"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPalette as BasaltCommandPalette,
  Kbd,
} from "@nocoo/basalt";
import {
  Activity,
  BarChart3,
  Building2,
  Database,
  FileText,
  Folder,
  Image,
  KeyRound,
  Loader2,
  Settings,
  Sparkles,
  Tag,
  UserRound,
  Users,
  type LucideIcon,
} from "@nocoo/basalt/icons";
import { filterCommandsByQuery } from "@/lib/command-filter";
import { sanitizeSnippet } from "@/lib/sanitize-snippet";
import { STATUS_COLORS } from "@/lib/status-colors";
import { cn } from "@/lib/utils";
import type { PostStatus, PostWithCategory } from "@/models/types";
import { POST_STATUS_LABELS } from "./post-form-helpers";

const CommandPaletteContext = createContext<{ open: boolean; setOpen: (open: boolean) => void }>({
  open: false,
  setOpen: () => undefined,
});

export function useCommandPalette() {
  return useContext(CommandPaletteContext);
}

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <CommandPaletteContext.Provider value={{ open, setOpen }}>
      {children}
    </CommandPaletteContext.Provider>
  );
}

const NAV_TUPLES: [string, string, string, LucideIcon, string[]][] = [
  ["nav-dashboard", "Dashboard", "/admin", BarChart3, ["dashboard", "analytics", "概览", "仪表盘"]],
  ["nav-posts", "文章", "/admin/posts", FileText, ["posts", "articles", "文章"]],
  ["nav-new-post", "新建文章", "/admin/posts/new", FileText, ["new", "create", "新建", "撰写"]],
  ["nav-media", "媒体库", "/admin/media", Image, ["media", "images", "媒体", "图片"]],
  ["nav-categories", "分类", "/admin/categories", Folder, ["categories", "分类"]],
  ["nav-tags", "标签", "/admin/tags", Tag, ["tags", "标签"]],
  ["nav-authors", "作者", "/admin/authors", UserRound, ["authors", "humans", "作者"]],
  ["nav-ai-agents", "AI 代理", "/admin/ai-agents", Users, ["ai", "agents", "代理"]],
  [
    "nav-site-identity",
    "站点身份",
    "/admin/site-identity",
    Building2,
    ["site", "identity", "branding", "站点", "身份", "品牌"],
  ],
  [
    "nav-settings",
    "设置",
    "/admin/settings",
    Settings,
    ["settings", "preferences", "设置", "偏好"],
  ],
  [
    "nav-ai-settings",
    "AI 设置",
    "/admin/ai-settings",
    Sparkles,
    ["ai", "settings", "provider", "ai 设置"],
  ],
  ["nav-mcp", "MCP 令牌", "/admin/mcp", KeyRound, ["mcp", "tokens", "api keys", "令牌"]],
  ["nav-backup", "备份", "/admin/backup", Database, ["backup", "restore", "备份"]],
  [
    "nav-system",
    "系统监控",
    "/admin/system",
    Activity,
    ["system", "memory", "monitor", "系统", "监控"],
  ],
];

const NAV_COMMANDS = NAV_TUPLES.map(([id, label, href, icon, keywords]) => ({
  id,
  label,
  href,
  icon,
  keywords,
}));

interface SearchResult {
  posts: PostWithCategory[];
  snippets: Record<string, string>;
  total: number;
}

export function CommandPalette() {
  const { open, setOpen } = useCommandPalette();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const router = useRouter();

  useEffect(() => {
    if (open) {
      setQuery("");
      setResults(null);
      setLoading(false);
    } else {
      abortRef.current?.abort();
    }
  }, [open]);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  const search = useCallback(async (q: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/search?q=${encodeURIComponent(q.trim())}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Search failed");
      setResults((await res.json()) as SearchResult);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setResults(null);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    clearTimeout(debounceRef.current);
    if (!value.trim()) {
      abortRef.current?.abort();
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(() => void search(value), 300);
  };

  const navigate = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const navCommands = useMemo(() => filterCommandsByQuery(NAV_COMMANDS, query), [query]);
  const posts = results?.posts ?? [];
  const snippets = results?.snippets ?? {};
  const showNoResults =
    query.trim().length > 0 && !loading && navCommands.length === 0 && posts.length === 0;

  return (
    <BasaltCommandPalette open={open} onOpenChange={setOpen} shouldFilter={false}>
      <CommandInput
        value={query}
        onValueChange={handleQueryChange}
        placeholder="搜索文章或跳转页面..."
        leading={
          loading ? (
            <Loader2 className="size-basalt-icon-lg shrink-0 animate-spin text-basalt-muted-foreground" />
          ) : undefined
        }
        trailing={<Kbd className="hidden sm:inline-flex">ESC</Kbd>}
      />
      <CommandList>
        {showNoResults && (
          <div className="py-8 text-center text-sm text-basalt-muted-foreground">没有找到结果</div>
        )}
        {navCommands.length > 0 && (
          <CommandGroup heading="导航">
            {navCommands.map((cmd) => (
              <CommandItem key={cmd.id} value={cmd.id} onSelect={() => navigate(cmd.href)}>
                <cmd.icon
                  className="h-4 w-4 shrink-0 text-basalt-muted-foreground"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="flex-1 truncate">{cmd.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {posts.length > 0 && (
          <CommandGroup heading="文章">
            {posts.map((post) => (
              <CommandItem
                key={post.id}
                value={`post-${post.id}`}
                onSelect={() => navigate(`/admin/posts/${post.id}/edit`)}
                className="flex-col items-stretch gap-1"
              >
                <div className="flex items-center gap-2">
                  <span className="flex-1 truncate text-sm font-medium">{post.title}</span>
                  <span
                    className={cn(
                      "inline-flex shrink-0 rounded-full px-2 py-0.5 text-2xs font-medium leading-none",
                      STATUS_COLORS[post.status as PostStatus] ?? "",
                    )}
                  >
                    {POST_STATUS_LABELS[post.status as PostStatus] ?? post.status}
                  </span>
                </div>
                {(post.category_name || snippets[post.id]) && (
                  <div className="flex items-center gap-2 text-xs text-basalt-muted-foreground">
                    {post.category_name && <span className="truncate">{post.category_name}</span>}
                    {post.category_name && snippets[post.id] && <span aria-hidden="true">·</span>}
                    {snippets[post.id] && (
                      <span
                        className="flex-1 truncate [&>mark]:bg-yellow-200 [&>mark]:text-yellow-900 dark:[&>mark]:bg-yellow-800/40 dark:[&>mark]:text-yellow-200"
                        // eslint-disable-next-line react/no-danger -- search snippet sanitized via sanitizeSnippet()
                        dangerouslySetInnerHTML={{ __html: sanitizeSnippet(snippets[post.id]) }}
                      />
                    )}
                  </div>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </BasaltCommandPalette>
  );
}
