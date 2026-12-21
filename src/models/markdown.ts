import { Marked, type MarkedExtension, type Token, type Tokens } from "marked";

export interface RenderMarkdownOptions {
  optimizeImages?: boolean;
  postTitle?: string;
}

export interface TocEntry {
  depth: 2 | 3;
  text: string;
  id: string;
}

function getOptimizableHosts(): string[] {
  const url = process.env.R2_PUBLIC_URL;
  if (!url) return [];
  try {
    return [new URL(url).hostname];
  } catch {
    return [];
  }
}

const SRCSET_WIDTHS = [640, 828, 1080, 1920];
const DEFAULT_WIDTH = 1080;
const IMAGE_QUALITY = 75;
const CONTENT_SIZES = "(max-width: 900px) 100vw, min(75vw, 1000px)";
const ALLOWED_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const TOC_SLUG_RE = /[^a-z0-9\u4e00-\u9fff]+/g;

const FOOTNOTE_LABEL = "[A-Za-z0-9_-]+";
const FOOTNOTE_DEF_RE = new RegExp(`^ {0,3}\\[\\^(${FOOTNOTE_LABEL})\\]:[ \\t]*([^\\n]*)(?:\\n|$)`);
const FOOTNOTE_DEF_START_RE = new RegExp(`\\n\\[\\^${FOOTNOTE_LABEL}\\]:`);
const FOOTNOTE_REF_RE = new RegExp(`^\\[\\^(${FOOTNOTE_LABEL})\\](?!:)`);
const NUMERIC_LABEL_RE = /^\d+$/;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(url: string): string | null {
  const normalized = url.replace(/\p{Cc}/gu, "").trim();
  if (!normalized) return null;
  try {
    const base = "https://markdown.invalid";
    const parsed = new URL(normalized, base);
    // Probe obfuscated schemes without deleting significant spaces in URL paths.
    const probe = new URL(normalized.replace(/\s/gu, ""), base);
    return ALLOWED_URL_PROTOCOLS.has(parsed.protocol) && ALLOWED_URL_PROTOCOLS.has(probe.protocol)
      ? normalized
      : null;
  } catch {
    return null;
  }
}

function filenameFromUrl(url: string): string {
  const { pathname } = new URL(url, "https://x");
  return pathname.slice(pathname.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
}

function altFallback(url: string, postTitle?: string): string {
  const filename = filenameFromUrl(url);
  if (postTitle && filename) return `${postTitle} - ${filename}`;
  return postTitle || filename || "";
}

function isOptimizableUrl(url: string): boolean {
  try {
    return getOptimizableHosts().includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

function nextImageUrl(src: string, width: number): string {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=${IMAGE_QUALITY}`;
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(TOC_SLUG_RE, "-")
    .replace(/^-|-$/g, "");
}

function createFootnoteExtension(): MarkedExtension {
  const defs = new Map<string, Token[]>();
  const refCount = new Map<string, number>();

  return {
    extensions: [
      {
        name: "footnoteDef",
        level: "block",
        start(src) {
          return src.match(FOOTNOTE_DEF_START_RE)?.index;
        },
        tokenizer(src) {
          const match = FOOTNOTE_DEF_RE.exec(src);
          if (!match) return;
          if (!defs.has(match[1])) defs.set(match[1], this.lexer.inlineTokens(match[2].trim()));
          return { type: "footnoteDef", raw: match[0] };
        },
        renderer() {
          return "";
        },
      },
      {
        name: "footnoteRef",
        level: "inline",
        start(src) {
          const i = src.indexOf("[^");
          return i === -1 ? undefined : i;
        },
        tokenizer(src) {
          const match = FOOTNOTE_REF_RE.exec(src);
          if (!match || !defs.has(match[1])) return;
          const label = match[1];
          const n = (refCount.get(label) ?? 0) + 1;
          refCount.set(label, n);
          return {
            type: "footnoteRef",
            raw: match[0],
            label,
            id: n === 1 ? `fnref-${label}` : `fnref-${label}-${n}`,
          };
        },
        renderer(token) {
          const label = escapeHtml(String(token.label));
          return `<sup class="footnote-ref"><a href="#fn-${label}" id="${escapeHtml(String(token.id))}">${label}</a></sup>`;
        },
      },
      {
        name: "footnoteSection",
        renderer(token) {
          const items = token.items as { label: string; tokens: Token[] }[];
          const lis = items
            .map(({ label, tokens }) => {
              const valueAttr = NUMERIC_LABEL_RE.test(label) ? ` value="${label}"` : "";
              return `<li id="fn-${escapeHtml(label)}"${valueAttr}>${this.parser.parseInline(tokens)}</li>`;
            })
            .join("\n");
          return `<section class="footnotes" aria-label="参考文献">\n<hr class="blog-hr">\n<ol>\n${lis}\n</ol>\n</section>\n`;
        },
      },
    ],
    hooks: {
      processAllTokens(tokens) {
        if (defs.size === 0) return tokens;
        const firstDef = tokens.findIndex((t) => t.type === "footnoteDef");
        for (
          let i = firstDef - 1;
          i >= 0 && (tokens[i].type === "space" || tokens[i].type === "hr");
          i--
        ) {
          tokens.splice(i, 1);
        }
        tokens.push({
          type: "footnoteSection",
          raw: "",
          items: [...defs.entries()].map(([label, t]) => ({ label, tokens: t })),
        });
        return tokens;
      },
    },
  };
}

function createRenderer(optimizeImages: boolean, postTitle?: string): MarkedExtension {
  return {
    renderer: {
      hr: () => '<hr class="blog-hr">\n',

      heading({ tokens, depth }: Tokens.Heading): string {
        const rendered = this.parser.parseInline(tokens);
        return `<h${depth} id="${slugifyHeading(rendered)}">${rendered}</h${depth}>\n`;
      },

      link({ href, tokens }: Tokens.Link): string {
        const safeHref = sanitizeUrl(href);
        const rendered = this.parser.parseInline(tokens);
        if (!safeHref) return rendered;
        const attrs = /^https?:\/\//i.test(safeHref)
          ? ' target="_blank" rel="noopener noreferrer"'
          : "";
        return `<a href="${escapeHtml(safeHref)}"${attrs}>${rendered}</a>`;
      },

      image({ href, text, title }: Tokens.Image): string {
        const safeHref = sanitizeUrl(href);
        if (!safeHref) return "";
        const alt = ` alt="${escapeHtml(text || title || altFallback(safeHref, postTitle))}"`;
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";

        if (optimizeImages && isOptimizableUrl(safeHref)) {
          const src = escapeHtml(nextImageUrl(safeHref, DEFAULT_WIDTH));
          const srcset = SRCSET_WIDTHS.map(
            (w) => `${escapeHtml(nextImageUrl(safeHref, w))} ${w}w`,
          ).join(", ");
          return `<img src="${src}" srcset="${srcset}" sizes="${CONTENT_SIZES}"${alt}${titleAttr} loading="lazy" decoding="async" data-original-src="${escapeHtml(safeHref)}">`;
        }
        return `<img src="${escapeHtml(safeHref)}"${alt}${titleAttr} loading="lazy">`;
      },

      code({ text, lang }: Tokens.Code): string {
        const safeLang = lang ? escapeHtml(lang) : "";
        const langAttr = safeLang ? ` class="language-${safeLang}"` : "";
        const langData = safeLang ? ` data-lang="${safeLang}"` : "";
        return `<pre class="blog-code-block"${langData}><code${langAttr}>${escapeHtml(text)}</code></pre>\n`;
      },

      html(token: Tokens.HTML | Tokens.Tag): string {
        return escapeHtml(token.text);
      },
    },
  };
}

export function renderMarkdown(markdown: string, options?: RenderMarkdownOptions): string {
  if (!markdown) return "";
  const marked = new Marked(
    createRenderer(options?.optimizeImages ?? false, options?.postTitle),
    createFootnoteExtension(),
  );
  return (marked.parse(markdown, { async: false }) as string).trim();
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, "");
}

export function extractToc(markdown: string): TocEntry[] {
  if (!markdown) return [];
  const entries: TocEntry[] = [];
  let inFence = false;
  for (const raw of markdown.split("\n")) {
    const line = raw.trimEnd();
    if (line.startsWith("```") || line.startsWith("~~~")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(/^(#{2,3})\s+(.+?)\s*#*\s*$/);
    if (!m) continue;
    const text = stripInlineMarkdown(m[2]).trim();
    const id = text ? slugifyHeading(text) : "";
    if (!id) continue;
    entries.push({ depth: m[1].length === 2 ? 2 : 3, text, id });
  }
  return entries;
}
