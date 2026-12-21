import { describe, expect, it } from "bun:test";
import { createMockPostWithAgent } from "@/data/core/test-utils";
import { renderMarkdown } from "../models/markdown";
import { POST_EXPORT_FORMATS, renderPostExport } from "./post-export";
import { inlineWeChatHtml } from "./wechat/formatter";

const empty = createMockPostWithAgent({ title: "", content: "", excerpt: null });

describe("post export", () => {
  it("dispatches formats, matches inlineWeChatHtml, and renders sanitized website output", () => {
    expect(POST_EXPORT_FORMATS).toEqual(["wechat", "website"]);
    expect(renderPostExport(empty, "wechat")).toEqual({ html: inlineWeChatHtml("") });
    expect(renderPostExport(empty, "website")).toEqual({ html: "", images: [] });

    const full = createMockPostWithAgent({
      content: "## Heading\n\n**Bold** and [ext](https://example.com/?a=1&b=2).",
      title: "Title <&>",
      excerpt: "Summary <&>",
      featured_image: "https://example.com/cover.png",
      reference_url: "https://example.com/source",
      reference_title: "Ref <&>",
      reference_description: "Desc <&>",
      reference_image: "https://example.com/ref.png",
    });
    const wechat = renderPostExport(full, "wechat").html;
    expect(wechat).toBe(
      inlineWeChatHtml(renderMarkdown(full.content), {
        title: full.title,
        excerpt: full.excerpt!,
        featuredImage: full.featured_image!,
        referenceUrl: full.reference_url!,
        referenceTitle: full.reference_title!,
        referenceDescription: full.reference_description!,
        referenceImage: full.reference_image!,
      }),
    );
    expect(wechat).toContain("wechat-footnotes");
    expect(wechat).toContain("wechat-reference-card");

    const site = renderPostExport(
      {
        ...empty,
        excerpt: "Hidden",
        content: "# First\n\n![D](./d.png)\n\n[Ok](/s) [Tel](tel:+1) <script>x</script>",
      },
      "website",
      "https://lizheng.blog/2026/10/p",
    );
    expect(site.html).toContain("<h2>First</h2>");
    expect(site.html).toContain('href="https://lizheng.blog/s"');
    expect(site.html).not.toMatch(/tel:|<script>|Hidden/);
    expect(site.images).toEqual([
      { index: 1, url: "https://lizheng.blog/2026/10/d.png", alt: "D", position: 1 },
    ]);
  });
});
