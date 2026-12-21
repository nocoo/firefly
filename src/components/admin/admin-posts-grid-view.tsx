"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { Eye, FileX, Pencil } from "@nocoo/basalt/icons";
import { EmptyState } from "@/components/empty-state";
import { formatDateDisplay } from "@/lib/seo";
import { STATUS_COLORS } from "@/lib/status-colors";
import type { PostStatus, PostWithCategory } from "@/models/types";
import { DeletePostButton } from "./delete-post-button";
import { POST_STATUS_LABELS, getPreviewUrl } from "./post-form-helpers";

const GRID_PAGE_SIZE = 36;
const CARD_ACTION =
  "flex h-8 w-8 items-center justify-center rounded-widget bg-basalt-card/90 text-basalt-card-foreground transition-colors hover:bg-basalt-card";

export function AdminPostsGridView({
  currentParams,
  selectedIds,
  onToggleSelect,
}: {
  currentParams: Record<string, string | undefined>;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
}) {
  const [posts, setPosts] = useState<PostWithCategory[]>([]);
  const [, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);
  const { status, category, tag, year, month } = currentParams;

  const fetchPosts = useCallback(
    async (pageNum: number) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      setLoading(true);
      try {
        const sp = new URLSearchParams({ page: String(pageNum), pageSize: String(GRID_PAGE_SIZE) });
        for (const [k, v] of Object.entries({ status, category, tag, year, month })) {
          if (v) sp.set(k, v);
        }
        const res = await fetch(`/api/admin/posts?${sp.toString()}`);
        if (!res.ok) throw new Error("Failed to fetch posts");
        const data = (await res.json()) as { posts: PostWithCategory[]; total: number };
        setPosts((prev) => (pageNum === 1 ? data.posts : [...prev, ...data.posts]));
        setHasMore(pageNum * GRID_PAGE_SIZE < data.total);
      } catch (err) {
        console.error("Failed to load posts:", err);
      } finally {
        setLoading(false);
        loadingRef.current = false;
      }
    },
    [status, category, tag, year, month],
  );

  useEffect(() => {
    setPosts([]);
    setPage(1);
    setHasMore(true);
    void fetchPosts(1);
  }, [fetchPosts]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loadingRef.current) {
          setPage((prev) => {
            const next = prev + 1;
            void fetchPosts(next);
            return next;
          });
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, fetchPosts]);

  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {posts.map((post) => {
          const selected = selectedIds.has(post.id);
          const editHref = `/admin/posts/${post.id}/edit`;
          return (
            <LayerCard
              key={post.id}
              padding="none"
              className={`group relative overflow-hidden transition-colors ${
                selected
                  ? "border-basalt-primary ring-2 ring-basalt-primary/20"
                  : "hover:border-basalt-primary/50"
              }`}
            >
              <div className="absolute top-2 left-2 z-10">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(e) => {
                    e.stopPropagation();
                    onToggleSelect(post.id);
                  }}
                  className={`h-4 w-4 cursor-pointer rounded border-basalt-border text-basalt-primary transition-opacity focus:ring-basalt-ring ${
                    selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                />
              </div>
              <Link href={editHref} className="block">
                {post.featured_image ? (
                  <div className="relative h-[var(--card-thumb-height)] bg-basalt-secondary">
                    <Image
                      src={post.featured_image}
                      alt={post.title}
                      fill
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 16vw"
                      className="object-cover"
                      unoptimized
                    />
                  </div>
                ) : (
                  <div className="h-[var(--card-thumb-height)] overflow-hidden bg-blog-bg p-3">
                    <p className="line-clamp-5 font-body text-base leading-snug text-blog-text">
                      {post.excerpt || post.title}
                    </p>
                  </div>
                )}
              </Link>
              <div className="absolute inset-x-0 top-0 flex h-[var(--card-thumb-height)] items-center justify-center gap-2 bg-zinc-950/40 opacity-0 transition-opacity group-hover:opacity-100">
                <a
                  href={getPreviewUrl(post)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className={CARD_ACTION}
                  title="预览"
                >
                  <Eye className="h-4 w-4" strokeWidth={1.5} />
                </a>
                <Link
                  href={editHref}
                  onClick={(e) => e.stopPropagation()}
                  className={CARD_ACTION}
                  title="编辑"
                >
                  <Pencil className="h-4 w-4" strokeWidth={1.5} />
                </Link>
                <DeletePostButton slug={post.slug} title={post.title} iconOnly />
              </div>
              <LayerCard.Body className="border-t border-basalt-border px-2.5 py-2">
                <Link
                  href={editHref}
                  className="line-clamp-2 block text-sm font-medium leading-snug text-basalt-foreground transition-colors hover:text-basalt-primary"
                >
                  {post.title}
                </Link>
              </LayerCard.Body>
              <LayerCard.Footer className="px-2.5 pt-0 pb-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-block rounded-full px-1.5 py-0.5 text-2xs font-medium leading-none ${STATUS_COLORS[post.status as PostStatus] ?? ""}`}
                  >
                    {POST_STATUS_LABELS[post.status as PostStatus] ?? post.status}
                  </span>
                  <span className="text-xs text-basalt-muted-foreground">
                    {post.published_at ? formatDateDisplay(post.published_at) : "—"}
                  </span>
                </div>
              </LayerCard.Footer>
            </LayerCard>
          );
        })}
      </div>
      <div ref={sentinelRef} className="h-1" />
      {loading && (
        <div className="py-4 text-center text-sm text-basalt-muted-foreground">加载中...</div>
      )}
      {!hasMore && posts.length > 0 && (
        <div className="py-4 text-center text-sm text-basalt-muted-foreground">没有更多文章</div>
      )}
      {!loading && posts.length === 0 && (
        <EmptyState icon={FileX} message="未找到文章" variant="admin" />
      )}
    </>
  );
}
