"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button } from "@nocoo/basalt/components/button";
import { ToggleGroup, ToggleGroupItem } from "@nocoo/basalt/components/toggle-group";
import { LayoutGrid, LayoutList } from "@nocoo/basalt/icons";
import { AdminPostsBulkActionBar } from "@/components/admin/admin-posts-bulk-action-bar";
import { AdminPostsGridView } from "@/components/admin/admin-posts-grid-view";
import { AdminPostsListView } from "@/components/admin/admin-posts-list-view";
import { PostFilters } from "@/components/admin/post-filters";
import type { PostYearCount } from "@/data/entities/post";
import type { Category, PostWithCategory, Tag } from "@/models/types";
import { AdminPageHeader } from "./page-header";

type ViewMode = "list" | "grid";
const VIEW_MODE_KEY = "firefly_posts_view_mode";

function subscribeViewMode(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === VIEW_MODE_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

interface PostWithTags extends PostWithCategory {
  tags: { id: string; name: string; slug: string }[];
}

export function AdminPostsClient({
  posts,
  total,
  categories,
  tags,
  yearCounts,
  currentParams,
  currentPage,
  pageSize,
  currentSortBy,
  currentSortOrder,
}: {
  posts: PostWithTags[];
  total: number;
  categories: Category[];
  tags: Tag[];
  yearCounts: PostYearCount[];
  currentParams: Record<string, string | undefined>;
  currentPage: number;
  pageSize: number;
  currentSortBy: string;
  currentSortOrder: string;
}) {
  const viewMode = useSyncExternalStore<ViewMode>(
    subscribeViewMode,
    () => (localStorage.getItem(VIEW_MODE_KEY) === "grid" ? "grid" : "list"),
    () => "list",
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    void currentParams;
    void currentPage;
    setSelectedIds(new Set());
  }, [currentParams, currentPage]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleAll = useCallback((allIds: string[]) => {
    setSelectedIds((prev) =>
      allIds.every((id) => prev.has(id)) ? new Set() : new Set([...prev, ...allIds]),
    );
  }, []);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="文章"
        description={`管理文章，共 ${total} 篇。`}
        backHref="/admin"
        backLabel="返回管理"
        actions={
          <>
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(value) => {
                if (value !== "list" && value !== "grid") return;
                localStorage.setItem(VIEW_MODE_KEY, value);
                window.dispatchEvent(new StorageEvent("storage", { key: VIEW_MODE_KEY }));
              }}
              aria-label="视图"
            >
              <ToggleGroupItem value="list" aria-label="列表视图">
                <LayoutList className="h-4 w-4" strokeWidth={1.5} />
              </ToggleGroupItem>
              <ToggleGroupItem value="grid" aria-label="网格视图">
                <LayoutGrid className="h-4 w-4" strokeWidth={1.5} />
              </ToggleGroupItem>
            </ToggleGroup>
            <Button asChild>
              <Link href="/admin/posts/new">新建文章</Link>
            </Button>
          </>
        }
        filters={<PostFilters categories={categories} tags={tags} yearCounts={yearCounts} />}
      />

      {selectedIds.size > 0 && (
        <AdminPostsBulkActionBar
          selectedIds={selectedIds}
          categories={categories}
          onClearSelection={() => setSelectedIds(new Set())}
        />
      )}

      {viewMode === "list" ? (
        <AdminPostsListView
          posts={posts}
          total={total}
          totalPages={Math.ceil(total / pageSize)}
          currentPage={currentPage}
          currentParams={currentParams}
          currentSortBy={currentSortBy}
          currentSortOrder={currentSortOrder}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleAll={handleToggleAll}
        />
      ) : (
        <AdminPostsGridView
          currentParams={currentParams}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
        />
      )}
    </div>
  );
}
