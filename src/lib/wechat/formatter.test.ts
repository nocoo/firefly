import juice from "juice";
import { afterEach, describe, expect, it, vi } from "bun:test";
import { extractPlainText, stripImagesFromHtml } from "./clipboard";
import { buildWeChatStructure, convertLinksToFootnotes, inlineWeChatHtml } from "./formatter";

describe("WeChat formatter & clipboard", () => {
  afterEach(() => vi.restoreAllMocks());

  it("converts external links to deduplicated footnotes, decodes entities, and handles fallback text", () => {
    const result = convertLinksToFootnotes(
      '<p><a href="https://example.com/?a=1&amp;b=2">A &amp; B</a> ' +
        '<a href="https://example.com/?a=1&amp;b=2">Again</a> <a href="not-a-url"></a></p>',
    );
    expect(result).toContain('<span>A &amp; B</span><sup class="wechat-footnote-ref">[1]</sup>');
    expect(result).toContain('<span>Again</span><sup class="wechat-footnote-ref">[1]</sup>');
    expect(result).toContain("A &amp; B: </span>");
    expect(result).toContain("https://example.com/?a=1&amp;b=2");
    expect(result).not.toContain("&amp;amp;");
    expect(result.match(/https:\/\/example\.com\/\?/g)).toHaveLength(1);
    expect(result).toContain("not-a-url: </span>");
  });

  it.each([
    '<a href="#h">Jump</a>',
    '<a href="/blog/a">Int</a>',
    '<a href="./r">Rel</a>',
    '<a href="../p">Up</a>',
    '<a href="https://mp.weixin.qq.com/s/1">WX</a>',
    '<a href="">Empty</a>',
    "<a>No href</a>",
  ])("skips footnote conversion for %s", (link) => {
    const result = convertLinksToFootnotes(`<p>${link}</p>`);
    expect(result).not.toContain("wechat-footnote");
  });

  it("builds structure with cover, optional header meta, reference card variants, and XSS escaping", () => {
    expect(buildWeChatStructure("")).toBe("");

    const full = buildWeChatStructure("<p>Body</p>", {
      title: "T",
      excerpt: "E",
      featuredImage: "https://example.com/c.jpg",
      referenceUrl: "https://example.com/s",
      referenceTitle: "Src",
      referenceImage: "https://example.com/r.jpg",
      referenceDescription: "Desc",
    });
    expect(full).toContain("wechat-featured-image");
    expect(full).not.toContain("wechat-post-title");
    expect(full).toContain("wechat-reference-img");
    expect(full).toContain("Desc");

    const header = buildWeChatStructure(
      "<p>Body</p>",
      {
        title: '<img src=x onerror="1">',
        excerpt: '<script>alert("x")</script>',
        featuredImage: "https://example.com/c.jpg",
      },
      { includeHeaderMeta: true },
    );
    expect(header).toContain("&lt;img src=x onerror=&quot;1&quot;&gt;");
    expect(header).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");

    const minimal = buildWeChatStructure("<p>B</p>", {
      featuredImage: "https://example.com/c.jpg",
      referenceUrl: "https://example.com/s",
      referenceImage: "https://example.com/r.jpg",
    });
    expect(minimal).toContain('alt="封面"');
    expect(minimal).toContain('<div class="wechat-reference-title">https://example.com/s</div>');
    expect(minimal).not.toContain("wechat-reference-desc");
    expect(
      buildWeChatStructure("<p>B</p>", { referenceUrl: "https://example.com/s" }),
    ).not.toContain("wechat-reference-img");
  });

  it("inlines CSS via juice and falls back on error", () => {
    const inlined = inlineWeChatHtml(
      "<h2>Section</h2><p>Text</p>",
      { title: "Art" },
      { includeHeaderMeta: true },
    );
    expect(inlined).toContain("font-size: 20px");
    expect(inlined).toContain("Art");

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(juice, "inlineContent").mockImplementation(() => {
      throw new Error("juice error");
    });
    expect(inlineWeChatHtml("<p>Fallback</p>")).toBe(
      '<section id="bm-md"><p>Fallback</p></section>',
    );
  });

  it("extracts plain text with block boundaries and strips images", () => {
    expect(
      extractPlainText(
        "<h1>Title</h1><p>First.</p><p>Second.</p><ul><li>One</li><li>Two</li></ul>",
      ),
    ).toBe("Title\n\nFirst.\n\nSecond.\n\nOne\nTwo");
    expect(
      stripImagesFromHtml(
        "<p>Intro</p><figure><img src='a.jpg'/><figcaption>Cap</figcaption></figure><p>A <img src='b.png'/> B</p>",
      ),
    ).toBe("<p>Intro</p><p>A  B</p>");
  });
});
