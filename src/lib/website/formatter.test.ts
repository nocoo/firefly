import { load } from "cheerio/slim";
import { describe, expect, it } from "bun:test";
import { absoluteWebsiteImageUrl, formatWebsiteHtml } from "./formatter";

const BASE = "https://lizheng.blog/2026/10/example-post";

describe("website HTML formatter", () => {
  it.each([
    "<h1>中文标题</h1><p>你好，世界！ café Ελληνικά 😀</p>",
    "<h1>&#x4e2d;&#x6587;标题</h1><p>&#20320;&#22909;，世界！ café Ελληνικά 😀</p>",
  ])("preserves Unicode without numeric entities: %s", (source) => {
    expect(formatWebsiteHtml(source, BASE).html).toBe(
      "<h2>中文标题</h2>\n<p>你好，世界！ café Ελληνικά 😀</p>",
    );
  });

  it("escapes HTML-special text, normalizes headings, and strips presentation attributes", () => {
    const escaped = formatWebsiteHtml(
      '<p>&lt;script&gt; &amp; &quot;中文&quot; &apos;文本&apos; &amp;lt;tag&amp;gt; <a href="https://example.com/?a=1&amp;b=2" target="_blank" onclick="alert(1)">链接</a></p>',
      BASE,
    );
    expect(escaped.html).toBe(
      '<p>&lt;script&gt; &amp; "中文" \'文本\' &amp;lt;tag&amp;gt; <a href="https://example.com/?a=1&amp;b=2">链接</a></p>',
    );

    const headings = [1, 2, 3, 4, 5, 6]
      .map((d) => `<h${d} id="h" class="t" style="color:red">H${d}</h${d}>`)
      .join("");
    const $ = load(formatWebsiteHtml(headings, BASE).html, null, false);
    expect($("h2")).toHaveLength(6);
    expect($("h1,h3,h4,h5,h6,[id],[class],[style]")).toHaveLength(0);
  });

  it.each([
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "java\rscript:alert(1)",
    "java&#x09;script:alert(1)",
    "java&#10;script:alert(1)",
    "java script:alert(1)",
    "&#1;javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,bad",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.com/file",
    "tel:+123",
    "TEL:+123",
    "te&#9;l:+123",
    "te\tl:+123",
    "https://[invalid",
    "",
    "   ",
  ])("unwraps unsafe/invalid href %j", (href) => {
    expect(formatWebsiteHtml(`<p><a href="${href}"><strong>Link</strong></a></p>`, BASE).html).toBe(
      "<p><strong>Link</strong></p>",
    );
  });

  it.each([
    ["https://example.com/path", "https://example.com/path"],
    ["http://example.com/path", "http://example.com/path"],
    ["mailto:writer@example.com", "mailto:writer@example.com"],
    ["/x?a=1&amp;b=2", "https://lizheng.blog/x?a=1&b=2"],
    ["../x", "https://lizheng.blog/2026/x"],
    ["./x", "https://lizheng.blog/2026/10/x"],
    ["x", "https://lizheng.blog/2026/10/x"],
    ["#anchor", `${BASE}#anchor`],
    ["?q=two words", `${BASE}?q=two%20words`],
    ["//cdn.example.com/x", "https://cdn.example.com/x"],
    ["HTTPS://EXAMPLE.COM:443/x", "https://example.com/x"],
    ["ht&#9;tps://example.com/x", "https://example.com/x"],
    ["/a b", "https://lizheng.blog/a%20b"],
    ["/a%20b", "https://lizheng.blog/a%20b"],
  ])("resolves allowed link %s -> %s", (source, expected) => {
    const html = formatWebsiteHtml(`<p><a href="${source}">Link</a></p>`, BASE).html;
    expect(load(html, null, false)("a").attr("href")).toBe(expected);
  });

  it("handles bare anchors, br, ol/li attributes, non-semantic wrappers, and empty HTML", () => {
    expect(formatWebsiteHtml("<p><a>Link</a></p>", BASE).html).toBe("<p>Link</p>");
    expect(formatWebsiteHtml('<p>One<br class="x">Two</p>', BASE).html).toBe("<p>One<br>Two</p>");
    expect(formatWebsiteHtml('<p><img src="/i.png"><br></p>', BASE).html).toBe(
      "<p><br></p>\n<p>[图片 1]</p>",
    );
    expect(
      formatWebsiteHtml(
        '<ol start="7" value="99" class="l"><li value="9" start="99">Item</li></ol><ul start="99"><li>Other</li></ul>',
        BASE,
      ).html,
    ).toBe('<ol start="7"><li value="9">Item</li></ol>\n<ul><li>Other</li></ul>');
    expect(
      formatWebsiteHtml(
        '<div class="w"><span>Text</span><p><del>Old</del><input type="checkbox">New</p><p><img src="/i.png"><hr></p></div>',
        BASE,
      ).html,
    ).toBe("<p>Text</p>\n<p>OldNew</p>\n<p>[图片 1]</p>\n<hr>\n<p></p>");
    expect(formatWebsiteHtml('<a href="/s">S</a><img src="/i.png">', BASE).html).toBe(
      '<p><a href="https://lizheng.blog/s">S</a></p>\n<p>[图片 1]</p>',
    );
    expect(formatWebsiteHtml(" \n\t", BASE)).toEqual({ html: "", images: [] });
    expect(() => formatWebsiteHtml("<p><img alt='x'></p>", BASE)).toThrow("missing");
  });

  it("extracts standalone, inline, nested, and linked images with positions", () => {
    const res = formatWebsiteHtml(
      '<h2>First</h2><p><img src="/one.png?a=1&amp;b=2" alt="One &amp; two"></p>' +
        '<p>Before <img src="./in.png" alt="In"> after</p><blockquote><p>Q <img src="../q.png"></p></blockquote>' +
        '<ul><li>L <img src="//cdn.example.com/l.png"></li><li><a href="/full"><strong><img src="/t.png"></strong></a></li></ul>',
      BASE,
    );
    expect(res.html).toBe(
      "<h2>First</h2>\n<p>[图片 1]</p>\n<p>Before  after</p>\n<p>[图片 2]</p>\n" +
        "<blockquote><p>Q </p></blockquote>\n<p>[图片 3]</p>\n<ul><li>L </li></ul>\n<p>[图片 4]</p>\n<p>[图片 5]</p>",
    );
    expect(res.images).toEqual([
      { index: 1, url: "https://lizheng.blog/one.png?a=1&b=2", alt: "One & two", position: 1 },
      { index: 2, url: "https://lizheng.blog/2026/10/in.png", alt: "In", position: 2 },
      { index: 3, url: "https://lizheng.blog/2026/q.png", alt: "", position: 3 },
      { index: 4, url: "https://cdn.example.com/l.png", alt: "", position: 4 },
      { index: 5, url: "https://lizheng.blog/t.png", alt: "", position: 4 },
    ]);
  });

  it.each([
    ["/cover.png", "https://lizheng.blog/cover.png"],
    ["./cover.png", "https://lizheng.blog/2026/10/cover.png"],
    ["https://assets.example.com/c.png", "https://assets.example.com/c.png"],
  ])("absoluteWebsiteImageUrl resolves %s", (src, expected) => {
    expect(absoluteWebsiteImageUrl(src, BASE)).toBe(expected);
  });

  it.each([
    ["data:image/png;base64,AA", "HTTP(S)"],
    ["mailto:a@b.com", "HTTP(S)"],
    ["https://u:p@example.com/a.png", "HTTP(S)"],
    ["", "missing"],
    ["   ", "missing"],
  ])("absoluteWebsiteImageUrl rejects %j", (src, err) => {
    expect(() => absoluteWebsiteImageUrl(src, BASE)).toThrow(err);
  });
});
