"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@nocoo/basalt/components/button";
import { toast } from "@nocoo/basalt/components/toast";
import { ImageIcon, Loader2, Upload, User, X } from "@nocoo/basalt/icons";

export function AvatarUploader({
  endpoint,
  name,
  avatarUrl,
  onAvatarChange,
  shape = "square",
  hint,
  uploadLabel,
  emptyKind = "user",
}: {
  endpoint: string;
  name: string;
  avatarUrl: string | null;
  onAvatarChange: (url: string | null) => void;
  shape?: "square" | "circle";
  hint?: string;
  uploadLabel?: string;
  emptyKind?: "user" | "image";
}) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (file: File) => {
    if (!file.type.startsWith("image/")) return void toast.danger("请选择图片文件");
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(endpoint, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "上传失败");
      const nextUrl =
        data.urls?.[128] ??
        data.urls?.[80] ??
        data.sizes?.find((s: { size: number; url: string }) => s.size === 80)?.url ??
        null;
      if (nextUrl) onAvatarChange(nextUrl);
      toast.success("图片已更新");
      router.refresh();
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : "上传失败");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async () => {
    setUploading(true);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      if (!res.ok) throw new Error("移除失败");
      onAvatarChange(null);
      toast.success("已移除");
      router.refresh();
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : "移除失败");
    } finally {
      setUploading(false);
    }
  };

  const isCircle = shape === "circle";

  return (
    <div className={isCircle ? "flex min-w-0 items-center gap-4" : "min-w-0 space-y-4"}>
      {!isCircle && <span className="block text-sm font-medium text-basalt-foreground">头像</span>}
      <div className="flex flex-wrap items-start gap-4 sm:flex-nowrap">
        <div
          className={`relative shrink-0 overflow-hidden border border-basalt-border bg-basalt-secondary ${
            isCircle ? "h-16 w-16 rounded-basalt-full" : "h-32 w-32 rounded-basalt-md"
          }`}
        >
          {avatarUrl ? (
            <>
              <img src={avatarUrl} alt={name} className="h-full w-full object-cover" />
              {!isCircle && (
                <Button
                  variant="secondary"
                  size="icon-sm"
                  onClick={handleDelete}
                  disabled={uploading}
                  className="absolute top-1 right-1"
                  aria-label="移除头像"
                  title="移除头像"
                >
                  <X aria-hidden="true" />
                </Button>
              )}
            </>
          ) : (
            <div className="flex h-full w-full items-center justify-center text-basalt-muted-foreground">
              {emptyKind === "image" ? (
                <ImageIcon className="h-7 w-7 opacity-40" />
              ) : isCircle ? (
                <User className="h-6 w-6" />
              ) : (
                <Upload className="h-8 w-8" />
              )}
            </div>
          )}
          {uploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-basalt-scrim">
              <Loader2 className="h-6 w-6 animate-spin text-basalt-primary-foreground" />
            </div>
          )}
        </div>

        <div className={isCircle ? "min-w-0 space-y-2 self-center" : "min-w-0 space-y-2"}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUpload(f);
            }}
            className="hidden"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={isCircle ? "secondary" : "outline"}
              size={isCircle ? "md" : "sm"}
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              loading={uploading}
              icon={<Upload />}
            >
              {uploadLabel ?? (avatarUrl && !isCircle ? "更换头像" : "上传头像")}
            </Button>
            {isCircle && avatarUrl && (
              <Button variant="secondary" disabled={uploading} onClick={handleDelete} icon={<X />}>
                移除
              </Button>
            )}
          </div>
          {hint && <p className="text-xs text-basalt-muted-foreground">{hint}</p>}
        </div>
      </div>
    </div>
  );
}
