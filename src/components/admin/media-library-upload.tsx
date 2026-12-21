"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "@nocoo/basalt/components/toast";
import type { MediaWithUrl } from "./media-library";

export type UploadStatus = "pending" | "uploading" | "success" | "error";

export interface UploadItem {
  id: string;
  name: string;
  size: number;
  status: UploadStatus;
  errorMessage?: string;
}

export function useMediaUpload(onUploadComplete: (item: MediaWithUrl) => void) {
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [queue, setQueue] = useState<UploadItem[]>([]);
  const dragCounterRef = useRef(0);
  const idCounterRef = useRef(0);
  const uploadingRef = useRef(false);

  const patchItem = useCallback(
    (id: string, patch: Partial<UploadItem>) =>
      setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it))),
    [],
  );

  const onDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (++dragCounterRef.current === 1) setDragOver(true);
  }, []);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (--dragCounterRef.current === 0) setDragOver(false);
  }, []);

  const dismissQueue = useCallback(() => {
    if (!uploadingRef.current) setQueue([]);
  }, []);

  const onDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setDragOver(false);
      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;
      if (uploadingRef.current) {
        toast.danger("当前批次仍在上传，请等待完成后再试");
        return;
      }

      const items: UploadItem[] = files.map((f) => ({
        id: `upload-${++idCounterRef.current}`,
        name: f.name,
        size: f.size,
        status: "pending",
      }));
      setQueue(items);
      uploadingRef.current = true;
      setUploading(true);
      let successCount = 0;

      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const itemId = items[i].id;
          patchItem(itemId, { status: "uploading" });
          try {
            const formData = new FormData();
            formData.append("file", file);
            const res = await fetch("/api/media", { method: "POST", body: formData });
            const data = await res.json();
            if (!res.ok) {
              const msg = data.error ?? "上传失败";
              patchItem(itemId, { status: "error", errorMessage: msg });
              toast.danger(`上传失败：${file.name}: ${msg}`);
              continue;
            }
            onUploadComplete({ ...data, url: data.url });
            successCount++;
            patchItem(itemId, { status: "success" });
          } catch (err) {
            patchItem(itemId, {
              status: "error",
              errorMessage: err instanceof Error ? err.message : "上传失败",
            });
            toast.danger(`上传失败：${file.name}`);
          }
        }
      } finally {
        uploadingRef.current = false;
        setUploading(false);
      }

      if (successCount > 0) toast.success(`已上传 ${successCount} 个文件`);
    },
    [onUploadComplete, patchItem],
  );

  return { dragOver, uploading, queue, dismissQueue, onDragEnter, onDragOver, onDragLeave, onDrop };
}
