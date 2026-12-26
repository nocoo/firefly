"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@nocoo/basalt/components/button";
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
      <Button
        variant={iconOnly ? "secondary" : "ghost"}
        size="icon-sm"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        disabled={deleting}
        aria-label="删除"
        title="删除"
      >
        <Trash2 className="text-basalt-danger" aria-hidden="true" />
      </Button>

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
