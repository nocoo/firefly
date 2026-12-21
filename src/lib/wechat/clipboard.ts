const BLOCK_TAGS = new Set("P DIV H1 H2 H3 H4 H5 H6 LI BLOCKQUOTE PRE SECTION TR".split(" "));
const UNESCAPE: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

export function extractPlainText(html: string): string {
  if (typeof document === "undefined") {
    return html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|h[1-6])>/gi, "\n\n")
      .replace(/<\/li>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&(amp|lt|gt|quot|#39);/g, (m) => UNESCAPE[m])
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const temp = document.createElement("div");
  temp.innerHTML = html;
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === "BR") return "\n";
    const text = Array.from(el.childNodes, walk).join("");
    if (!BLOCK_TAGS.has(tag)) return text;
    return tag === "LI" ? `• ${text.trim()}\n` : `${text.trim()}\n\n`;
  };
  return walk(temp)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function copyViaExecCommand(html: string): boolean {
  if (typeof document === "undefined") return false;
  const container = document.createElement("div");
  Object.assign(container.style, { position: "fixed", left: "-9999px", top: "0" });
  container.innerHTML = html;
  document.body.appendChild(container);

  const sel = window.getSelection();
  const saved = sel ? Array.from({ length: sel.rangeCount }, (_, i) => sel.getRangeAt(i)) : [];
  try {
    const range = document.createRange();
    range.selectNodeContents(container);
    sel?.removeAllRanges();
    sel?.addRange(range);
    return document.execCommand("copy");
  } catch (err) {
    console.error("execCommand copy error:", err);
    return false;
  } finally {
    if (sel) {
      sel.removeAllRanges();
      for (const r of saved) sel.addRange(r);
    }
    container.remove();
  }
}

export function stripImagesFromHtml(html: string): string {
  if (typeof document !== "undefined") {
    const temp = document.createElement("div");
    temp.innerHTML = html;
    for (const el of Array.from(temp.querySelectorAll("img, picture, figure"))) el.remove();
    return temp.innerHTML;
  }
  return html
    .replace(/<(figure|picture)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<img\b[^>]*\/?>/gi, "");
}

export async function copyHtmlToClipboard(html: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof ClipboardItem !== "undefined"
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([extractPlainText(html)], { type: "text/plain" }),
        }),
      ]);
      return true;
    } catch (err) {
      console.warn("navigator.clipboard.write failed, falling back to execCommand:", err);
    }
  }
  return copyViaExecCommand(html);
}
