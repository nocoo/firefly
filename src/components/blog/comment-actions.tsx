"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@nocoo/basalt/components/confirm-dialog";
import { toast } from "@nocoo/basalt/components/toast";
import { Loader2, Trash2 } from "@nocoo/basalt/icons";

export function DeleteCommentButton({
  commentId,
  authorName,
}: {
  commentId: string;
  authorName: string;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [open, setOpen] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/comments/${commentId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setOpen(false);
      router.refresh();
    } catch {
      toast.danger("删除评论失败");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={deleting}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-basalt-destructive/80 transition-colors hover:bg-basalt-destructive/10 hover:text-basalt-destructive disabled:opacity-50"
        aria-label="删除"
      >
        <Trash2 className="h-3 w-3" strokeWidth={1.5} />
        删除
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`确认删除 ${authorName} 的评论？`}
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

export function CommentForm({ postId, enabled }: { postId: string; enabled: boolean }) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!enabled) {
    return (
      <p className="mt-6 text-sm text-blog-muted">留言功能仅站长开启 — 通过邮件或社交链接联系。</p>
    );
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ post_id: postId, content }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        return void toast.danger(data.error ?? "发表评论失败");
      }
      toast.success("评论已发表");
      setContent("");
      router.refresh();
    } catch {
      toast.danger("发表评论失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-3">
      <label htmlFor="comment-content" className="sr-only">
        评论内容
      </label>
      <textarea
        id="comment-content"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={4}
        maxLength={4000}
        placeholder="写下你的评论..."
        className="w-full rounded-widget border border-blog-separator bg-blog-bg px-3 py-2 text-sm text-blog-text placeholder:text-blog-muted focus:border-blog-accent focus:outline-none"
        required
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-blog-muted">{content.length} / 4000</span>
        <button
          type="submit"
          disabled={submitting || !content.trim()}
          className="inline-flex items-center gap-2 rounded-widget bg-blog-accent px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {submitting && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
          )}
          {submitting ? "发表中..." : "发表评论"}
        </button>
      </div>
    </form>
  );
}
