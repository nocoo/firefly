"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Badge } from "@nocoo/basalt/components/badge";
import { Button, LinkButton } from "@nocoo/basalt/components/button";
import { Checkbox } from "@nocoo/basalt/components/checkbox";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { Eye, FileX, Pencil } from "@nocoo/basalt/icons";
import { formatDateDisplay } from "@/lib/seo";
import { STATUS_TONES } from "@/lib/status-colors";
import type { PostStatus, PostWithCategory } from "@/models/types";
import { DeletePostButton } from "./delete-post-button";
import { POST_STATUS_LABELS, getPreviewUrl } from "./post-form-helpers";

const GRID_PAGE_SIZE = 36;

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
            <LayerCard key={post.id} outlined={selected} className="group relative min-w-0">
              <div
                className={`absolute top-2 left-2 z-10 transition-opacity ${
                  selected
                    ? "opacity-100"
                    : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                <Checkbox
                  checked={selected}
                  onCheckedChange={() => onToggleSelect(post.id)}
                  aria-label={`选择 ${post.title}`}
                />
              </div>
              <Link href={editHref} className="block border-b border-basalt-border">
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
              <div className="absolute inset-x-0 top-0 flex h-[var(--card-thumb-height)] items-center justify-center gap-2 bg-basalt-scrim opacity-0 transition-opacity group-hover:opacity-100">
                <LinkButton
                  variant="secondary"
                  size="icon-sm"
                  href={getPreviewUrl(post)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  aria-label="预览"
                  title="预览"
                >
                  <Eye aria-hidden="true" />
                </LinkButton>
                <Button variant="secondary" size="icon-sm" asChild>
                  <Link
                    href={editHref}
                    onClick={(e) => e.stopPropagation()}
                    aria-label="编辑"
                    title="编辑"
                  >
                    <Pencil aria-hidden="true" />
                  </Link>
                </Button>
                <DeletePostButton slug={post.slug} title={post.title} iconOnly />
              </div>
              <LayerCard.Body>
                <Link
                  href={editHref}
                  className="line-clamp-2 block text-sm font-medium leading-snug text-basalt-foreground transition-colors hover:text-basalt-primary"
                >
                  {post.title}
                </Link>
              </LayerCard.Body>
              <LayerCard.Footer className="justify-start">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={STATUS_TONES[post.status as PostStatus] ?? "neutral"}>
                    {POST_STATUS_LABELS[post.status as PostStatus] ?? post.status}
                  </Badge>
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
        <LayerCard>
          <LayerCard.Empty icon={<FileX />} title="未找到文章" />
        </LayerCard>
      )}
    </>
  );
}
