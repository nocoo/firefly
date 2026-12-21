"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@nocoo/basalt/components/button";
import { ConfirmDialog, useConfirm } from "@nocoo/basalt/components/confirm-dialog";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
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
const ICON_BTN =
  "rounded-md p-1.5 text-basalt-muted-foreground transition-colors hover:bg-basalt-accent hover:text-basalt-foreground";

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

      {error && (
        <div className="rounded-widget border border-basalt-destructive/50 bg-basalt-destructive/10 px-4 py-3 text-sm text-basalt-destructive">
          {error}
        </div>
      )}

      {(creating || editing) && (
        <div className="space-y-3 rounded-widget border border-basalt-border bg-basalt-secondary/50 p-4">
          <h3 className="text-sm font-medium text-basalt-foreground">
            {editing ? `编辑${label}` : `新建${label}`}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="taxonomy-name" label="名称" className="space-y-1">
              <Input
                id="taxonomy-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="名称"
              />
            </Field>
            <Field htmlFor="taxonomy-slug" label="别名" className="space-y-1" error={slugError}>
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
          <Field htmlFor="taxonomy-description" label="描述（可选）" className="space-y-1">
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
        </div>
      )}

      <div className="overflow-x-auto rounded-widget bg-basalt-secondary ring-1 ring-basalt-border/80 shadow-basalt-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-basalt-border bg-basalt-secondary/50 text-basalt-muted-foreground">
              {sortable && <th className="w-16 py-3 pr-0 pl-2" />}
              <th className="px-4 py-3 text-left font-medium">名称</th>
              <th className="hidden px-4 py-3 text-left font-medium sm:table-cell">别名</th>
              <th className="hidden px-4 py-3 text-left font-medium md:table-cell">描述</th>
              <th className="px-4 py-3 text-center font-medium">文章数</th>
              <th className="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {orderedItems.length === 0 ? (
              <tr>
                <td
                  colSpan={sortable ? 6 : 5}
                  className="px-4 py-8 text-center text-basalt-muted-foreground"
                >
                  {sortable ? "暂无分类" : "暂无标签"}
                </td>
              </tr>
            ) : (
              orderedItems.map((item, index) => (
                <tr
                  key={item.id}
                  className="border-b border-basalt-border transition-colors last:border-0 hover:bg-basalt-accent/50"
                >
                  {sortable && (
                    <td className="w-16 py-3 pr-0 pl-2">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => void move(index, -1)}
                          disabled={index === 0}
                          aria-label="Move up"
                          className="rounded p-1 text-basalt-muted-foreground transition-colors hover:bg-basalt-accent hover:text-basalt-foreground disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void move(index, 1)}
                          disabled={index === orderedItems.length - 1}
                          aria-label="Move down"
                          className="rounded p-1 text-basalt-muted-foreground transition-colors hover:bg-basalt-accent hover:text-basalt-foreground disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </td>
                  )}
                  <td className="px-4 py-3 font-medium text-basalt-foreground">{item.name}</td>
                  <td className="hidden px-4 py-3 text-basalt-muted-foreground sm:table-cell">
                    {item.slug}
                  </td>
                  <td className="hidden px-4 py-3 text-basalt-muted-foreground md:table-cell">
                    {item.description ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-center text-basalt-muted-foreground">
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
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {(item.total_posts ?? item.post_count) > 0 && (
                        <Link
                          href={`/admin/posts?${type}=${item.id}`}
                          className={ICON_BTN}
                          title="查看全部"
                        >
                          <ExternalLink className="h-4 w-4" strokeWidth={1.5} />
                        </Link>
                      )}
                      <button
                        type="button"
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
                        className={ICON_BTN}
                        title="编辑"
                      >
                        <Pencil className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="rounded-md p-1.5 text-basalt-muted-foreground transition-colors hover:bg-basalt-destructive/10 hover:text-basalt-destructive"
                        title="删除"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
