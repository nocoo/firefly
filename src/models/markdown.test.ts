import { describe, expect, it, vi } from "bun:test";
import { extractToc, renderMarkdown, sanitizeUrl } from "./markdown";

const ASSETS_IMG = "https://assets.example.com/2026/02/photo.jpg";

describe("renderMarkdown", () => {
  it.each([
    ["empty", "", ""],
    [
      "headings + slug ids",
      "# Hello World\n\n## Sub Section",
      '<h1 id="hello-world">Hello World</h1>',
    ],
    [
      "bold & italic & code",
      "**bold** *italic* `code`",
      "<strong>bold</strong> <em>italic</em> <code>code</code>",
    ],
    [
      "external link",
      "[Ex](https://example.com)",
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">Ex</a>',
    ],
    ["internal link", "[About](/about)", '<a href="/about">About</a>'],
    ["bare relative link", "[Guide](docs/start.html)", '<a href="docs/start.html">Guide</a>'],
    [
      "mailto link",
      "[mail](mailto:user@example.com)",
      '<a href="mailto:user@example.com">mail</a>',
    ],
    ["unordered list", "- a\n- b", "<ul>"],
    ["ordered list", "1. a\n2. b", "<ol>"],
    ["blockquote", "> quote", "<blockquote>"],
    ["table", "| A |\n|---|\n| 1 |", "<table>"],
    ["thematic break", "---", '<hr class="blog-hr">'],
    [
      "code block w/ lang",
      "```ts\nconst x = 1;\n```",
      '<pre class="blog-code-block" data-lang="ts"><code class="language-ts">',
    ],
    ["code block w/o lang", "```\nplain\n```", '<pre class="blog-code-block"><code>plain'],
  ])("renders %s", (_label, md, expected) => {
    const html = renderMarkdown(md);
    if (expected === "") expect(html).toBe("");
    else expect(html).toContain(expected);
  });

  it("renders images with alt/title/postTitle/filename fallbacks and lazy loading", () => {
    expect(renderMarkdown("![Alt](https://ex.com/a.jpg)")).toBe(
      '<p><img src="https://ex.com/a.jpg" alt="Alt" loading="lazy"></p>',
    );
    expect(renderMarkdown('![](https://ex.com/a.jpg "Title")')).toContain(
      'alt="Title" title="Title"',
    );
    expect(renderMarkdown("![](https://ex.com/sunset.jpg)", { postTitle: "Trip" })).toContain(
      'alt="Trip - sunset"',
    );
    expect(renderMarkdown("![](https://ex.com/sunset.jpg)")).toContain('alt="sunset"');
    expect(renderMarkdown("![](https://ex.com/)", { postTitle: "Trip" })).toContain('alt="Trip"');
    expect(renderMarkdown("![](https://ex.com/)")).toContain('alt=""');
    expect(renderMarkdown("![](https://ex.com:99999/a.jpg)")).not.toContain("<img");
  });

  it("escapes XSS in HTML, code blocks, headings, links, and image attributes", () => {
    expect(renderMarkdown('<script>alert("xss")</script>')).not.toContain("<script>");
    expect(renderMarkdown("```html\n<script>x</script>\n```")).toContain("&lt;script&gt;");
    expect(renderMarkdown("# <img src=x onerror=alert(1)> **Bold**")).toContain(
      "&lt;img src=x onerror=alert(1)&gt; <strong>Bold</strong>",
    );
    expect(renderMarkdown("[<script>x</script> **B**](https://ex.com)")).toContain(
      "&lt;script&gt;x&lt;/script&gt; <strong>B</strong>",
    );
    expect(renderMarkdown('[q](https://ex.com/?a="1")')).toContain("&quot;1&quot;");
    expect(renderMarkdown('![a"b](https://ex.com/a.jpg)')).toContain('alt="a&quot;b"');
  });

  it.each([
    ["tel:+1234567890", "tel:+1234567890"],
    ["TEL:+1-234-567;ext=89", "TEL:+1-234-567;ext=89"],
    ["te\tl:+1234567890", "tel:+1234567890"],
  ])("preserves tel: link %j without target=_blank", (href, expected) => {
    const html = renderMarkdown(`[**Call**](<${href}>)`);
    expect(html).toContain(`href="${expected}"`);
    expect(html).toContain("<strong>Call</strong>");
    expect(html).not.toContain('target="_blank"');
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,alert(1)",
    "vbscript:msgbox(1)",
    "java\tscript:alert(1)",
    "jav\u0000ascript:alert(1)",
    "java script:alert(1)",
    "\u0001javascript:alert(1)",
    "ftp://example.com/file",
    "https://[invalid",
  ])("blocks unsafe or malformed link/image URL: %j", (href) => {
    const linkHtml = renderMarkdown(`[**click**](<${href}>)`);
    expect(linkHtml).not.toContain("href=");
    expect(linkHtml).toContain("<strong>click</strong>");
    expect(renderMarkdown(`![img](<${href}>)`)).not.toContain("<img");
  });

  it("handles GFM footnotes: refs, duplicate defs, numeric/named labels, unreferenced, unknown, fenced, HR cleanup", () => {
    const md = [
      "Text[^4] again[^4] and named[^note] and unknown[^missing].",
      "",
      "```",
      "[^4]: inside code",
      "```",
      "",
      "---",
      "",
      "[^4]: First <script>x</script>",
      "[^4]: Duplicate ignored",
      "[^note]: Named def",
      "[^9]: Unreferenced",
    ].join("\n");
    const html = renderMarkdown(md);
    expect(html).toContain('href="#fn-4" id="fnref-4"');
    expect(html).toContain('href="#fn-4" id="fnref-4-2"');
    expect(html).toContain('<li id="fn-4" value="4">First &lt;script&gt;x&lt;/script&gt;</li>');
    expect(html).not.toContain("Duplicate ignored");
    expect(html).toContain('<li id="fn-note">Named def</li>');
    expect(html).toContain('<li id="fn-9" value="9">Unreferenced</li>');
    expect(html).toContain("unknown[^missing]");
    expect(html.match(/<hr class="blog-hr">/g)).toHaveLength(1);

    // Document starting directly with a footnote def (firstDef === 0)
    expect(renderMarkdown("[^1]: Solo")).toContain('<li id="fn-1" value="1">Solo</li>');
  });

  it("optimizes only R2 host images when optimizeImages=true", () => {
    vi.stubEnv("R2_PUBLIC_URL", "https://assets.example.com");
    try {
      const raw = renderMarkdown(`![P](${ASSETS_IMG})`);
      expect(raw).not.toContain("srcset=");

      const opt = renderMarkdown(`![P](${ASSETS_IMG})`, { optimizeImages: true });
      expect(opt).toContain(
        `/_next/image?url=${encodeURIComponent(ASSETS_IMG)}&amp;w=1080&amp;q=75`,
      );
      expect(opt).toContain("srcset=");
      expect(opt).toContain("sizes=");
      expect(opt).toContain('decoding="async"');
      expect(opt).toContain(`data-original-src="${ASSETS_IMG}"`);

      // External and relative images remain unproxied
      expect(
        renderMarkdown("![E](https://other.com/a.jpg) ![R](/img/a.jpg)", { optimizeImages: true }),
      ).not.toContain("/_next/image");

      for (const val of ["", "not-a-valid-url"]) {
        vi.stubEnv("R2_PUBLIC_URL", val);
        expect(renderMarkdown(`![P](${ASSETS_IMG})`, { optimizeImages: true })).not.toContain(
          "/_next/image",
        );
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("sanitizeUrl", () => {
  it.each([
    ["tel:+1234567890", "tel:+1234567890"],
    ["\u0001te\tl:+123\r456\n7890 ", "tel:+1234567890"],
    [" \u0000ht\ttps://exa\rmple.com/a\n b \u001f", "https://example.com/a b"],
    ["/a b", "/a b"],
    ["../a b", "../a b"],
    ["#heading", "#heading"],
    ["//example.com/path", "//example.com/path"],
    ["", null],
    [" \t\n", null],
    ["java\nscript:alert(1)", null],
    ["java\u007fscript:alert(1)", null],
    ["java\u00a0script:alert(1)", null],
    ["java\u2003script:alert(1)", null],
  ])("sanitizeUrl(%j) -> %j", (input, expected) => {
    expect(sanitizeUrl(input)).toBe(expected);
  });
});

describe("extractToc", () => {
  it("extracts h2/h3 with matching slugs, strips inline markdown, skips fences/empty/punctuation-only", () => {
    expect(extractToc("")).toEqual([]);
    const md = [
      "# Ignored H1",
      "## **Bold** & `code` [link](https://ex.com)",
      "### 中文标题",
      "#### Ignored H4",
      "```ts",
      "## Inside Fence",
      "```",
      "~~~",
      "### Inside Tilde",
      "~~~",
      "## <span></span>",
      "## !!!",
    ].join("\n");
    expect(extractToc(md)).toEqual([
      { depth: 2, text: "Bold & code link", id: "bold-code-link" },
      { depth: 3, text: "中文标题", id: "中文标题" },
    ]);
  });
});
