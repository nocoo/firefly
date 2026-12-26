"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@nocoo/basalt/components/button";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { toast } from "@nocoo/basalt/components/toast";
import { X } from "@nocoo/basalt/icons";
import type { Category } from "@/models/types";
import { FilterSelect } from "./post-filters";
import { POST_STATUS_LABELS } from "./post-form-helpers";

export function AdminPostsBulkActionBar({
  selectedIds,
  categories,
  onClearSelection,
}: {
  selectedIds: Set<string>;
  categories: Category[];
  onClearSelection: () => void;
}) {
  const router = useRouter();
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkCategory, setBulkCategory] = useState("");
  const [applying, setApplying] = useState(false);

  const handleApply = async () => {
    const updates: Record<string, unknown> = {};
    if (bulkStatus) updates.status = bulkStatus;
    if (bulkCategory === "__none__") updates.category_id = null;
    else if (bulkCategory) updates.category_id = bulkCategory;
    if (Object.keys(updates).length === 0) return;

    setApplying(true);
    try {
      const res = await fetch("/api/admin/posts/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [...selectedIds], updates }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "批量更新失败");
      onClearSelection();
      setBulkStatus("");
      setBulkCategory("");
      router.refresh();
      if (data.changed > 0) toast.success(`已更新 ${data.changed} 篇文章`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "批量更新失败");
    } finally {
      setApplying(false);
    }
  };

  return (
    <LayerCard padding="sm" outlined className="sticky top-0 z-20">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-basalt-foreground">{`已选 ${selectedIds.size} 篇`}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClearSelection}
            aria-label="取消全选"
            title="取消全选"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <div className="h-5 w-px bg-basalt-border" />
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-xs text-basalt-muted-foreground">设置状态</span>
          <FilterSelect
            ariaLabel="设置状态"
            className="w-auto"
            value={bulkStatus}
            onValueChange={setBulkStatus}
            emptyLabel="—"
            options={Object.entries(POST_STATUS_LABELS)}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-xs text-basalt-muted-foreground">设置分类</span>
          <FilterSelect
            ariaLabel="设置分类"
            className="w-auto"
            value={bulkCategory}
            onValueChange={setBulkCategory}
            emptyLabel="—"
            options={[["__none__", "无分类"], ...categories.map((c) => [c.id, c.name] as const)]}
          />
        </div>
        <Button
          size="sm"
          onClick={handleApply}
          disabled={applying || (!bulkStatus && !bulkCategory)}
          loading={applying}
        >
          {applying ? "应用中..." : "应用"}
        </Button>
      </div>
    </LayerCard>
  );
}
