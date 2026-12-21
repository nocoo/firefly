"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@nocoo/basalt/components/confirm-dialog";
import { toast } from "@nocoo/basalt/components/toast";
import { Trash2 } from "@nocoo/basalt/icons";

export function DeletePostButton({
  slug,
  title,
  iconOnly,
}: {
  slug: string;
  title: string;
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [open, setOpen] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/posts/${slug}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "删除文章失败");
      }
      setOpen(false);
      toast.success("删除", { description: title });
      router.refresh();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        disabled={deleting}
        className={
          iconOnly
            ? "flex h-8 w-8 items-center justify-center rounded-widget bg-white/90 text-basalt-destructive transition-colors hover:bg-white disabled:opacity-50"
            : "rounded-md p-1.5 text-basalt-muted-foreground transition-colors hover:bg-basalt-destructive/10 hover:text-basalt-destructive disabled:opacity-50"
        }
        title="删除"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
      </button>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`确认删除「${title}」？此操作不可撤销。`}
        description=""
        variant="destructive"
        confirmLabel="删除"
        cancelLabel="取消"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </>
  );
}
