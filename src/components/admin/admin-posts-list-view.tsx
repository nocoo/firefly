"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@nocoo/basalt/components/badge";
import { Button, LinkButton } from "@nocoo/basalt/components/button";
import { Checkbox } from "@nocoo/basalt/components/checkbox";
import { Empty } from "@nocoo/basalt/components/empty";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { Pagination } from "@nocoo/basalt/components/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@nocoo/basalt/components/table";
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
import { STATUS_TONES } from "@/lib/status-colors";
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
      <LayerCard padding="none">
        <div className="overflow-x-auto" data-basalt-table-container="" data-edge="attached">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allSelected ? true : someSelected ? "indeterminate" : false}
                    onCheckedChange={() => onToggleAll(allIds)}
                    aria-label={allSelected ? "取消全选" : "全选"}
                  />
                </TableHead>
                {COLUMNS.map(([column, label, cls, sortable]) => {
                  if (!sortable) {
                    return (
                      <TableHead key={column} className={cls}>
                        {label}
                      </TableHead>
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
                    <TableHead
                      key={column}
                      className={cls}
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
                    </TableHead>
                  );
                })}
                <TableHead textAlign="end">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {posts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="p-0">
                    <Empty size="sm" title="未找到文章" />
                  </TableCell>
                </TableRow>
              ) : (
                posts.map((post) => {
                  const isSelected = selectedIds.has(post.id);
                  return (
                    <TableRow key={post.id} variant={isSelected ? "selected" : "default"}>
                      <TableCell className="w-10">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => onToggleSelect(post.id)}
                          aria-label={`选择 ${post.title}`}
                        />
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/admin/posts/${post.id}/edit`}
                          className="font-medium text-basalt-foreground transition-colors hover:text-basalt-primary"
                        >
                          {post.title}
                        </Link>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge tone={STATUS_TONES[post.status as PostStatus] ?? "neutral"} dot>
                          {POST_STATUS_LABELS[post.status as PostStatus] ?? post.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden text-basalt-muted-foreground md:table-cell">
                        {post.category_name ?? "—"}
                      </TableCell>
                      <TableCell className="hidden text-basalt-muted-foreground md:table-cell">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                          {post.comment_count ?? 0}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-basalt-muted-foreground lg:table-cell">
                        {post.tags.length === 0 ? (
                          "—"
                        ) : (
                          <div className="flex max-w-52 flex-wrap gap-1">
                            {post.tags.slice(0, 3).map((tag) => (
                              <Badge key={tag.id} tone="neutral">
                                {tag.name}
                              </Badge>
                            ))}
                            {post.tags.length > 3 && (
                              <span className="text-xs text-basalt-muted-foreground">
                                +{post.tags.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-basalt-muted-foreground xl:table-cell">
                        {post.published_at ? formatDateDisplay(post.published_at) : "—"}
                      </TableCell>
                      <TableCell className="hidden text-basalt-muted-foreground xl:table-cell">
                        {formatDateDisplay(post.created_at)}
                      </TableCell>
                      <TableCell textAlign="end">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon-sm" asChild>
                            <Link
                              href={`/admin/posts/${post.id}/edit`}
                              aria-label="编辑"
                              title="编辑"
                            >
                              <Pencil aria-hidden="true" />
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => void copyLink(post)}
                            aria-label="复制链接"
                            title="复制链接"
                          >
                            <Link2 aria-hidden="true" />
                          </Button>
                          <LinkButton
                            variant="ghost"
                            size="icon-sm"
                            href={getPreviewUrl(post)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="在新标签页打开"
                            title="在新标签页打开"
                          >
                            <ExternalLink aria-hidden="true" />
                          </LinkButton>
                          <DeletePostButton slug={post.slug} title={post.title} />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </LayerCard>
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
