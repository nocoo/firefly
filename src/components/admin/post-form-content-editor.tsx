"use client";

import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from "react";
import { SegmentControl } from "@nocoo/basalt/components/segment-control";
import { Textarea } from "@nocoo/basalt/components/textarea";
import { Paperclip, X } from "@nocoo/basalt/icons";
import { ArticleBody } from "@/components/blog/article-body";
import { renderMarkdown } from "@/models/markdown";
import { CopyButton } from "./copy-button";

export interface UploadResult {
  id: string;
  url: string;
  filename: string;
}

export interface PostContentEditorHandle {
  focusVisible: () => void;
}

export const PostContentEditor = forwardRef<
  PostContentEditorHandle,
  {
    content: string;
    onContentChange: (next: string) => void;
    uploadedMedia: UploadResult[];
    onUploadedMediaChange: React.Dispatch<React.SetStateAction<UploadResult[]>>;
    postId?: string;
    error?: string | null;
  }
>(function PostContentEditor(
  { content, onContentChange, uploadedMedia, onUploadedMediaChange, postId, error },
  ref,
) {
  const [previewMode, setPreviewMode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewHtml = useMemo(
    () => (previewMode && content ? renderMarkdown(content) : ""),
    [previewMode, content],
  );

  useImperativeHandle(
    ref,
    () => ({
      focusVisible: () => {
        setPreviewMode(false);
        requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (!el) return;
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus({ preventScroll: true });
        });
      },
    }),
    [],
  );

  const uploadFile = useCallback(
    async (file: File) => {
      setUploading(true);
      setUploadError(null);
      try {
        const formData = new FormData();
        formData.append("file", file);
        if (postId) formData.append("post_id", postId);
        const res = await fetch("/api/media", { method: "POST", body: formData });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "上传失败");
        onUploadedMediaChange((prev) => [
          { id: data.id, url: data.url, filename: file.name },
          ...prev,
        ]);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "上传失败");
      } finally {
        setUploading(false);
      }
    },
    [postId, onUploadedMediaChange],
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label
          id="content-label"
          htmlFor="content-desktop"
          className="text-sm font-medium text-basalt-foreground"
        >
          内容 (Markdown)
        </label>
        <SegmentControl
          options={[
            { value: "write", label: "编辑" },
            { value: "preview", label: "预览" },
          ]}
          value={previewMode ? "preview" : "write"}
          onValueChange={(v) => setPreviewMode(v === "preview")}
          className="lg:hidden"
        />
      </div>

      {previewMode && (
        <div className="blog-preview-theme min-h-[480px] overflow-y-auto rounded-widget border border-basalt-border lg:hidden">
          {content ? (
            <ArticleBody html={previewHtml} />
          ) : (
            <p className="text-sm text-basalt-muted-foreground">暂无内容可预览</p>
          )}
        </div>
      )}

      <div className={previewMode ? "hidden lg:block" : ""}>
        <div className="mb-2">
          <div
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files[0];
              if (file?.type.startsWith("image/")) void uploadFile(file);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            className={`flex items-center gap-2 rounded-widget border border-dashed px-3 py-2 text-xs transition-colors ${
              dragOver
                ? "border-basalt-primary bg-basalt-primary/5"
                : "border-basalt-border hover:border-basalt-muted-foreground"
            }`}
          >
            <label className="cursor-pointer text-basalt-muted-foreground transition-colors hover:text-basalt-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Paperclip className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                {uploading ? "上传中..." : "上传图片"}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp,image/avif"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadFile(file);
                  e.target.value = "";
                }}
                disabled={uploading}
                className="sr-only"
              />
            </label>
            {!uploading && <span className="text-basalt-muted-foreground/60">或拖拽上传</span>}
          </div>
          {uploadError && <p className="mt-1 text-xs text-basalt-destructive">{uploadError}</p>}
          {uploadedMedia.length > 0 && (
            <div className="mt-2 max-h-[200px] space-y-1.5 overflow-y-auto">
              {uploadedMedia.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 rounded-widget border border-basalt-border bg-basalt-secondary/50 px-3 py-2"
                >
                  <img
                    src={r.url}
                    alt={r.filename}
                    className="h-10 w-10 shrink-0 rounded object-cover"
                  />
                  <div className="flex flex-1 gap-1.5">
                    <CopyButton
                      text={r.url}
                      label="复制链接"
                      copiedLabel="已复制！"
                      variant="ghost"
                    />
                    <CopyButton
                      text={`![${r.filename}](${r.url})`}
                      label="复制 Markdown"
                      copiedLabel="已复制！"
                      variant="ghost"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUploadedMediaChange((prev) => prev.filter((item) => item.id !== r.id))
                    }
                    className="shrink-0 rounded p-1 text-basalt-muted-foreground/60 transition-colors hover:bg-basalt-accent hover:text-basalt-foreground"
                    aria-label="关闭"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <Textarea
          ref={textareaRef}
          id="content-desktop"
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
          required
          rows={20}
          className={`min-h-[480px] font-mono ${error ? "border-basalt-destructive" : ""}`}
          placeholder="使用 Markdown 编写文章内容..."
          {...(error ? { "aria-invalid": true as const, "aria-describedby": "content-error" } : {})}
        />
      </div>
      {error && (
        <p id="content-error" className="text-xs text-basalt-destructive">
          {error}
        </p>
      )}
    </div>
  );
});
