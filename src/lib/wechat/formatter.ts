import juice from "juice";
import { WECHAT_THEME_CSS } from "./theme";

export interface WeChatPostMetadata {
  title?: string | undefined;
  excerpt?: string | undefined;
  featuredImage?: string | undefined;
  referenceUrl?: string | undefined;
  referenceTitle?: string | undefined;
  referenceDescription?: string | undefined;
  referenceImage?: string | undefined;
}

export interface ConvertWechatOptions {
  referenceTitle?: string | undefined;
  includeHeaderMeta?: boolean | undefined;
}

const UNESCAPE: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};
const ESCAPE: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const decodeEntities = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => UNESCAPE[m]);
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPE[c]);

function shouldSkipFootnote(href: string): boolean {
  if (/^(#|\/|\.\.?\/)/.test(href)) return true;
  try {
    return new URL(href).hostname === "mp.weixin.qq.com";
  } catch {
    return false;
  }
}

export function convertLinksToFootnotes(html: string, referenceTitle = "参考链接"): string {
  const links: { id: number; href: string; text: string }[] = [];
  const hrefToId = new Map<string, number>();

  const transformed = html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (match, attrs, content) => {
    const hrefMatch = attrs.match(/href=(["'])(.*?)\1/i);
    const decodedHref = decodeEntities(hrefMatch ? hrefMatch[2].trim() : "");
    if (!decodedHref || shouldSkipFootnote(decodedHref)) return match;

    let id = hrefToId.get(decodedHref);
    if (!id) {
      id = links.length + 1;
      hrefToId.set(decodedHref, id);
      const text = decodeEntities(content.replace(/<[^>]+>/g, "").trim()) || decodedHref;
      links.push({ id, href: decodedHref, text });
    }
    return `<span>${content}</span><sup class="wechat-footnote-ref">[${id}]</sup>`;
  });

  if (links.length === 0) return transformed;

  const items = links
    .map(
      (l) =>
        `<li><span>${escapeHtml(l.text)}: </span><span style="word-break: break-all;">${escapeHtml(l.href)}</span></li>`,
    )
    .join("");
  return `${transformed}<section class="wechat-footnotes"><h4>${escapeHtml(referenceTitle)}</h4><ol>${items}</ol></section>`;
}

export function buildWeChatStructure(
  contentHtml: string,
  meta?: WeChatPostMetadata,
  options?: ConvertWechatOptions,
): string {
  const parts: string[] = [];
  const includeHeader = options?.includeHeaderMeta ?? false;

  if (meta?.featuredImage) {
    parts.push(
      `<div class="wechat-featured-image"><img src="${escapeHtml(meta.featuredImage)}" alt="${escapeHtml(meta.title || "封面")}"/></div>`,
    );
  }
  if (includeHeader && meta?.title) {
    parts.push(`<h1 class="wechat-post-title">${escapeHtml(meta.title)}</h1>`);
  }
  if (includeHeader && meta?.excerpt) {
    parts.push(`<div class="wechat-post-excerpt">${escapeHtml(meta.excerpt)}</div>`);
  }
  if (meta?.referenceUrl) {
    const img = meta.referenceImage
      ? `<div class="wechat-reference-img"><img src="${escapeHtml(meta.referenceImage)}" alt="${escapeHtml(meta.referenceTitle || "")}"/></div>`
      : "";
    const desc = meta.referenceDescription
      ? `<div class="wechat-reference-desc">${escapeHtml(meta.referenceDescription)}</div>`
      : "";
    parts.push(
      `<div class="wechat-reference-card">${img}<div class="wechat-reference-body">` +
        `<div class="wechat-reference-title">${escapeHtml(meta.referenceTitle || meta.referenceUrl)}</div>` +
        `${desc}<div class="wechat-reference-url">${escapeHtml(meta.referenceUrl)}</div></div></div>`,
    );
  }

  parts.push(convertLinksToFootnotes(contentHtml, options?.referenceTitle));
  return parts.join("\n");
}

export function inlineWeChatHtml(
  rawHtml: string,
  meta?: WeChatPostMetadata,
  options?: ConvertWechatOptions,
): string {
  const wrapped = `<section id="bm-md">${buildWeChatStructure(rawHtml, meta, options)}</section>`;
  try {
    return juice.inlineContent(wrapped, WECHAT_THEME_CSS, {
      inlinePseudoElements: true,
      preserveImportant: true,
    });
  } catch (err) {
    console.error("Failed to inline WeChat HTML styles:", err);
    return wrapped;
  }
}
