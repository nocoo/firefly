"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "@nocoo/basalt/icons";
import { createPortal } from "react-dom";

export function CodeBlockActions() {
  const [blocks, setBlocks] = useState<HTMLPreElement[]>([]);

  useEffect(() => {
    const root = document.querySelector(".blog-content");
    if (!root) return;
    const found = Array.from(root.querySelectorAll<HTMLPreElement>("pre.blog-code-block"));
    for (const el of found) {
      if (getComputedStyle(el).position === "static") el.style.position = "relative";
    }
    setBlocks(found);
  }, []);

  return blocks.length === 0 ? null : blocks.map((el, i) => <CodeBlockOverlay key={i} pre={el} />);
}

function CodeBlockOverlay({ pre }: { pre: HTMLPreElement }) {
  const lang = pre.dataset.lang ?? null;
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    const text = pre.querySelector("code")?.textContent ?? pre.textContent ?? "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return createPortal(
    <div className="blog-code-actions" aria-hidden={false}>
      {lang && <span className="blog-code-lang">{lang}</span>}
      <button
        type="button"
        onClick={onCopy}
        className="blog-code-copy"
        aria-label={copied ? "已复制" : "复制代码"}
        title={copied ? "已复制" : "复制代码"}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        )}
      </button>
    </div>,
    pre,
  );
}
