"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@nocoo/basalt/components/dialog";

interface ImageLightboxProps {
  src: string;
  alt?: string;
  open: boolean;
  onClose: () => void;
  children?: ReactNode;
  previewContent?: ReactNode;
}

export function ImageLightbox({
  src,
  alt,
  open,
  onClose,
  children,
  previewContent,
}: ImageLightboxProps) {
  const hasPanel = Boolean(children);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        closeLabel="关闭预览"
        className={`w-auto p-0 sm:w-auto sm:p-0 ${
          hasPanel ? "overflow-y-auto" : "overflow-hidden border-0 bg-transparent shadow-none"
        }`}
      >
        <DialogTitle className="sr-only">{alt || "图片预览"}</DialogTitle>
        <div
          className={`flex min-h-0 flex-1 ${
            hasPanel
              ? "flex-col bg-basalt-card md:flex-row"
              : "items-center justify-center overflow-hidden"
          }`}
        >
          <div
            className={`flex flex-1 items-center justify-center p-4 ${
              hasPanel ? "bg-basalt-well md:min-w-96" : ""
            }`}
          >
            {previewContent ?? (
              <img
                src={src}
                alt={alt ?? ""}
                className="max-h-[60dvh] max-w-full rounded-basalt-sm object-contain md:max-h-[80dvh]"
              />
            )}
          </div>
          {children ? (
            <div className="flex w-full flex-col gap-4 border-t border-basalt-border p-4 md:w-72 md:border-t-0 md:border-l">
              {children}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
