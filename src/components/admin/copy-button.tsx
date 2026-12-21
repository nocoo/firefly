"use client";

import { useState } from "react";
import { Button, type ButtonProps } from "@nocoo/basalt/components/button";
import { toast } from "@nocoo/basalt/components/toast";
import { Check, Copy } from "@nocoo/basalt/icons";

export interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  ariaLabel?: string;
  title?: string;
  toastMessage?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  onCopy?: () => void;
}

export function CopyButton({
  text,
  label,
  copiedLabel = "已复制",
  ariaLabel,
  title,
  toastMessage,
  variant = "outline",
  size = label ? "sm" : "icon-sm",
  className,
  onCopy,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleClick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (toastMessage) toast.success(toastMessage);
      onCopy?.();
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.danger("复制失败");
    }
  };

  return (
    <Button
      variant={variant}
      size={size}
      onClick={handleClick}
      aria-label={ariaLabel ?? title ?? label ?? "复制"}
      title={title ?? ariaLabel ?? label ?? "复制"}
      className={className}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      {label ? <span>{copied ? copiedLabel : label}</span> : null}
    </Button>
  );
}
