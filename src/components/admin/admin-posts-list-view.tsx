"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pagination } from "@nocoo/basalt/components/pagination";
import { toast } from "@nocoo/basalt/components/toast";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ExternalLink,
  Link2,
  MessageSquare,
  Pencil,
} from "@nocoo/basalt/icons";
import { DeletePostButton } from "@/components/admin/delete-post-button";
import { formatDateDisplay } from "@/lib/seo";
import { STATUS_COLORS } from "@/lib/status-colors";
import type { PostStatus, PostWithCategory } from "@/models/types";
import { POST_STATUS_LABELS, getPreviewUrl } from "./post-form-helpers";

interface PostWithTags extends PostWithCategory {
  tags: { id: string; name: string; slug: string }[];
}

const COLUMNS = [
  ["title", "标题", "", true],
  ["status", "状态", "hidden sm:table-cell", false],
  ["category", "分类", "hidden md:table-cell", false],
  ["comment_count", "评论", "hidden md:table-cell", true],
  ["tags", "标签", "hidden lg:table-cell", false],
  ["published_at", "发布时间", "hidden xl:table-cell", true],
  ["created_at", "创建时间", "hidden xl:table-cell", true],
] as const;

const ACTION_BTN =
  "rounded-md p-1.5 text-basalt-muted-foreground transition-colors hover:bg-basalt-accent hover:text-basalt-foreground";

export function AdminPostsListView({
  posts,
  totalPages,
  currentPage,
  currentParams,
  currentSortBy,
  currentSortOrder,
  selectedIds,
  onToggleSelect,
  onToggleAll,
}: {
  posts: PostWithTags[];
  total: number;
  totalPages: number;
  currentPage: number;
  currentParams: Record<string, string | undefined>;
  currentSortBy: string;
  currentSortOrder: string;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleAll: (allIds: string[]) => void;
}) {
  const router = useRouter();
  const allIds = posts.map((p) => p.id);
  const allSelected = posts.length > 0 && allIds.every((id) => selectedIds.has(id));
  const someSelected = posts.length > 0 && allIds.some((id) => selectedIds.has(id));

  const copyLink = async (post: PostWithCategory) => {
    const path = getPreviewUrl(post);
    const url = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("链接已复制到剪贴板");
    } catch {
      toast.danger("复制链接失败");
    }
  };

  return (
    <>
      <div className="overflow-x-auto rounded-widget bg-basalt-secondary ring-1 ring-basalt-border/80 shadow-basalt-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-basalt-border bg-basalt-secondary/50">
              <th className="w-10 px-3 py-3">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected && !allSelected;
                  }}
                  onChange={() => onToggleAll(allIds)}
                  className="h-4 w-4 cursor-pointer rounded border-basalt-border text-basalt-primary focus:ring-basalt-ring"
                  aria-label={allSelected ? "取消全选" : "全选"}
                />
              </th>
              {COLUMNS.map(([column, label, cls, sortable]) => {
                if (!sortable) {
                  return (
                    <th
                      key={column}
                      className={`px-4 py-3 text-left font-medium text-basalt-muted-foreground ${cls}`}
                    >
                      {label}
                    </th>
                  );
                }
                const active = currentSortBy === column;
                const sp = new URLSearchParams();
                for (const [k, v] of Object.entries(currentParams)) {
                  if (v && k !== "sort_by" && k !== "sort_order" && k !== "page") sp.set(k, v);
                }
                sp.set("sort_by", column);
                sp.set("sort_order", active && currentSortOrder === "desc" ? "asc" : "desc");
                const Icon = active
                  ? currentSortOrder === "asc"
                    ? ArrowUp
                    : ArrowDown
                  : ArrowUpDown;
                return (
                  <th
                    key={column}
                    className={`px-4 py-3 text-left font-medium text-basalt-muted-foreground ${cls}`}
                    aria-sort={
                      active ? (currentSortOrder === "asc" ? "ascending" : "descending") : "none"
                    }
                  >
                    <Link
                      href={`/admin/posts?${sp.toString()}`}
                      className={`inline-flex items-center gap-1 transition-colors hover:text-basalt-foreground ${active ? "text-basalt-foreground" : ""}`}
                    >
                      {label}
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Link>
                  </th>
                );
              })}
              <th className="px-4 py-3 text-right font-medium text-basalt-muted-foreground">
                操作
              </th>
            </tr>
          </thead>
          <tbody>
            {posts.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-basalt-muted-foreground">
                  未找到文章
                </td>
              </tr>
            ) : (
              posts.map((post) => {
                const isSelected = selectedIds.has(post.id);
                return (
                  <tr
                    key={post.id}
                    className={`border-b border-basalt-border transition-colors last:border-0 ${isSelected ? "bg-basalt-primary/5" : "hover:bg-basalt-accent/50"}`}
                  >
                    <td className="w-10 px-3 py-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(post.id)}
                        className="h-4 w-4 cursor-pointer rounded border-basalt-border text-basalt-primary focus:ring-basalt-ring"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/posts/${post.id}/edit`}
                        className="font-medium text-basalt-foreground transition-colors hover:text-basalt-primary"
                      >
                        {post.title}
                      </Link>
                    </td>
                    <td className="hidden px-4 py-3 sm:table-cell">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[post.status as PostStatus] ?? ""}`}
                      >
                        {POST_STATUS_LABELS[post.status as PostStatus] ?? post.status}
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 text-basalt-muted-foreground md:table-cell">
                      {post.category_name ?? "—"}
                    </td>
                    <td className="hidden px-4 py-3 text-basalt-muted-foreground md:table-cell">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {post.comment_count ?? 0}
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 text-basalt-muted-foreground lg:table-cell">
                      {post.tags.length === 0 ? (
                        "—"
                      ) : (
                        <div className="flex max-w-[200px] flex-wrap gap-1">
                          {post.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag.id}
                              className="inline-block rounded-md bg-basalt-accent px-1.5 py-0.5 text-xs"
                            >
                              {tag.name}
                            </span>
                          ))}
                          {post.tags.length > 3 && (
                            <span className="text-xs text-basalt-muted-foreground">
                              +{post.tags.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 text-basalt-muted-foreground xl:table-cell">
                      {post.published_at ? formatDateDisplay(post.published_at) : "—"}
                    </td>
                    <td className="hidden px-4 py-3 text-basalt-muted-foreground xl:table-cell">
                      {formatDateDisplay(post.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/admin/posts/${post.id}/edit`}
                          className={ACTION_BTN}
                          title="编辑"
                        >
                          <Pencil className="h-4 w-4" strokeWidth={1.5} />
                        </Link>
                        <button
                          type="button"
                          onClick={() => void copyLink(post)}
                          className={ACTION_BTN}
                          title="复制链接"
                        >
                          <Link2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                        <a
                          href={getPreviewUrl(post)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={ACTION_BTN}
                          title="在新标签页打开"
                        >
                          <ExternalLink className="h-4 w-4" strokeWidth={1.5} />
                        </a>
                        <DeletePostButton slug={post.slug} title={post.title} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex justify-center pt-4">
          <Pagination
            page={currentPage}
            pageCount={totalPages}
            showPageNumbers
            aria-label="分页"
            onPageChange={(page) => {
              const sp = new URLSearchParams();
              for (const [k, v] of Object.entries(currentParams)) {
                if (v && k !== "page") sp.set(k, v);
              }
              if (page > 1) sp.set("page", String(page));
              const qs = sp.toString();
              router.push(qs ? `/admin/posts?${qs}` : "/admin/posts");
            }}
          />
        </div>
      )}
    </>
  );
}
