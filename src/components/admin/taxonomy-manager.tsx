"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banner } from "@nocoo/basalt/components/banner";
import { Button } from "@nocoo/basalt/components/button";
import { ConfirmDialog, useConfirm } from "@nocoo/basalt/components/confirm-dialog";
import { Empty } from "@nocoo/basalt/components/empty";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@nocoo/basalt/components/table";
import { toast } from "@nocoo/basalt/components/toast";
import { ChevronDown, ChevronUp, ExternalLink, Pencil, Trash2 } from "@nocoo/basalt/icons";
import { formatSlugError, validateSlug } from "@/lib/slug-validation";
import { AdminPageHeader } from "./page-header";

export interface TaxonomyItem {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  post_count: number;
  total_posts?: number;
  published_posts?: number;
  draft_posts?: number;
}

const EMPTY_FORM = { name: "", slug: "", description: "" };

export function TaxonomyManager({
  type,
  items: initialItems,
  apiBase,
}: {
  type: "category" | "tag";
  items: TaxonomyItem[];
  apiBase: string;
}) {
  const router = useRouter();
  const { confirm, dialogProps } = useConfirm();
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [orderedItems, setOrderedItems] = useState(initialItems);

  if (initialItems !== orderedItems && initialItems.length !== orderedItems.length) {
    setOrderedItems(initialItems);
  }

  const label = type === "category" ? "分类" : "标签";
  const sortable = type === "category";
  const hasStats = sortable && orderedItems.some((i) => i.total_posts !== undefined);

  const resetForm = useCallback(() => {
    setForm(EMPTY_FORM);
    setEditing(null);
    setCreating(false);
    setError(null);
    setSlugError(null);
  }, []);

  const checkSlug = () => {
    const peers = new Set(orderedItems.map((it) => it.slug));
    const currentSlug = editing ? orderedItems.find((it) => it.id === editing)?.slug : undefined;
    if (currentSlug) peers.delete(currentSlug);
    const err = validateSlug(form.slug, peers);
    setSlugError(err ? formatSlugError(err) : null);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.slug.trim()) return setError("名称和别名为必填项");
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, string> = { name: form.name.trim(), slug: form.slug.trim() };
      if (form.description.trim()) body.description = form.description.trim();
      const editItem = editing ? orderedItems.find((i) => i.id === editing) : null;
      const res = await fetch(editItem ? `${apiBase}/${editItem.slug}` : apiBase, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? `保存${label}失败`);
      resetForm();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (item: TaxonomyItem) => {
    void confirm({
      title: `确认删除${label}「${item.name}」？此操作不可撤销。`,
      description: "",
      confirmLabel: "删除",
      cancelLabel: "取消",
      variant: "destructive",
      onConfirm: async () => {
        try {
          const res = await fetch(`${apiBase}/${item.slug}`, { method: "DELETE" });
          if (!res.ok) throw new Error((await res.json()).error ?? `删除${label}失败`);
          toast.success("删除", { description: item.name });
          router.refresh();
        } catch (err) {
          toast.danger(err instanceof Error ? err.message : "未知错误");
        }
      },
    });
  };

  const move = useCallback(
    async (index: number, direction: -1 | 1) => {
      const target = index + direction;
      if (target < 0 || target >= orderedItems.length) return;
      const previous = orderedItems;
      const reordered = [...orderedItems];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      setOrderedItems(reordered);
      try {
        const res = await fetch(`${apiBase}/reorder`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: reordered.map((i) => i.id) }),
        });
        if (!res.ok) throw new Error("Failed to save order");
        toast.success("排序已保存");
      } catch {
        setOrderedItems(previous);
        toast.danger("未知错误");
      }
    },
    [orderedItems, apiBase],
  );

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={label}
        description={`管理文章${label}，共 ${initialItems.length} 个${label}`}
        backHref="/admin"
        backLabel="返回管理"
        actions={
          !creating && !editing ? (
            <Button
              onClick={() => {
                resetForm();
                setCreating(true);
              }}
            >{`新建${label}`}</Button>
          ) : undefined
        }
      />

      {error && <Banner tone="danger">{error}</Banner>}

      {(creating || editing) && (
        <LayerCard>
          <LayerCard.Header>
            <LayerCard.Title>{editing ? `编辑${label}` : `新建${label}`}</LayerCard.Title>
          </LayerCard.Header>
          <LayerCard.Body className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field htmlFor="taxonomy-name" label="名称" className="min-w-0">
                <Input
                  id="taxonomy-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="名称"
                />
              </Field>
              <Field htmlFor="taxonomy-slug" label="别名" error={slugError} className="min-w-0">
                <Input
                  id="taxonomy-slug"
                  value={form.slug}
                  onChange={(e) => {
                    setForm({ ...form, slug: e.target.value });
                    if (slugError) setSlugError(null);
                  }}
                  onBlur={checkSlug}
                  placeholder="别名"
                />
              </Field>
            </div>
            <Field htmlFor="taxonomy-description" label="描述（可选）">
              <Input
                id="taxonomy-description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="描述（可选）"
              />
            </Field>
            <div className="flex gap-2">
              <Button onClick={handleSave} disabled={saving || Boolean(slugError)} size="sm">
                {saving ? "保存中..." : "保存"}
              </Button>
              <Button onClick={resetForm} variant="outline" size="sm">
                取消
              </Button>
            </div>
          </LayerCard.Body>
        </LayerCard>
      )}

      <LayerCard padding="none">
        <div className="overflow-x-auto" data-basalt-table-container="" data-edge="attached">
          <Table>
            <TableHeader>
              <TableRow>
                {sortable && <TableHead className="w-20" />}
                <TableHead>名称</TableHead>
                <TableHead className="hidden sm:table-cell">别名</TableHead>
                <TableHead className="hidden md:table-cell">描述</TableHead>
                <TableHead className="text-center">文章数</TableHead>
                <TableHead textAlign="end">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orderedItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={sortable ? 6 : 5} className="p-0">
                    <Empty size="sm" title={sortable ? "暂无分类" : "暂无标签"} />
                  </TableCell>
                </TableRow>
              ) : (
                orderedItems.map((item, index) => (
                  <TableRow key={item.id}>
                    {sortable && (
                      <TableCell className="w-20">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => void move(index, -1)}
                            disabled={index === 0}
                            aria-label="Move up"
                            title="上移"
                          >
                            <ChevronUp aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => void move(index, 1)}
                            disabled={index === orderedItems.length - 1}
                            aria-label="Move down"
                            title="下移"
                          >
                            <ChevronDown aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                    <TableCell className="font-medium text-basalt-foreground">
                      {item.name}
                    </TableCell>
                    <TableCell className="hidden text-basalt-muted-foreground sm:table-cell">
                      {item.slug}
                    </TableCell>
                    <TableCell className="hidden text-basalt-muted-foreground md:table-cell">
                      {item.description ?? "—"}
                    </TableCell>
                    <TableCell className="text-center tabular-nums text-basalt-muted-foreground">
                      {hasStats ? (
                        <span
                          title={`已发布: ${item.published_posts ?? 0}, 草稿: ${item.draft_posts ?? 0}`}
                        >
                          {item.total_posts ?? 0}
                          <span className="ml-1 text-xs text-basalt-muted-foreground/60">
                            ({item.published_posts ?? 0}/{item.draft_posts ?? 0})
                          </span>
                        </span>
                      ) : (
                        item.post_count
                      )}
                    </TableCell>
                    <TableCell textAlign="end">
                      <div className="flex items-center justify-end gap-1">
                        {(item.total_posts ?? item.post_count) > 0 && (
                          <Button variant="ghost" size="icon-sm" asChild>
                            <Link
                              href={`/admin/posts?${type}=${item.id}`}
                              aria-label="查看全部"
                              title="查看全部"
                            >
                              <ExternalLink aria-hidden="true" />
                            </Link>
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            setCreating(false);
                            setEditing(item.id);
                            setForm({
                              name: item.name,
                              slug: item.slug,
                              description: item.description ?? "",
                            });
                            setError(null);
                            setSlugError(null);
                          }}
                          aria-label="编辑"
                          title="编辑"
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handleDelete(item)}
                          aria-label="删除"
                          title="删除"
                        >
                          <Trash2 className="text-basalt-danger" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </LayerCard>
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
