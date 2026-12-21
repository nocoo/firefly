import { describe, expect, it } from "bun:test";
import { excerptFromContent, readingTime, slugify } from "./post";

describe("slugify", () => {
  it.each([
    ["Hello World", "hello-world"],
    ["  Hello   World  ", "hello-world"],
    ["Hello, World! How's it?", "hello-world-hows-it"],
    ["Hello---World", "hello-world"],
    ["我的博客文章", "我的博客文章"],
    ["Hello 世界 Test", "hello-世界-test"],
    ["Top 10 Tips for 2026", "top-10-tips-for-2026"],
    ["Hello <World> & Friends", "hello-world-friends"],
    ["", ""],
  ])("slugify(%j) -> %j", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });
});

describe("readingTime", () => {
  it.each([
    ["", 1],
    ["Hello world", 1],
    [Array(400).fill("word").join(" "), 2],
    [Array(250).fill("word").join(" "), 2],
    ["中".repeat(600), 2],
    [`\`\`\`\nconst x = 1;\n\`\`\`\n# Title\n**bold** [link](u)`, 1],
  ])("readingTime -> %i min", (content, expected) => {
    expect(readingTime(content)).toBe(expected);
  });
});

describe("excerptFromContent", () => {
  it("strips markdown/HTML/code, collapses whitespace, and truncates at word or hard boundary", () => {
    expect(excerptFromContent("")).toBe("");
    expect(excerptFromContent("Short text")).toBe("Short text");
    expect(excerptFromContent("Supercalifragilisticexpialidocious", 10)).toBe("Supercalif");
    expect(excerptFromContent("The quick brown fox jumps over the lazy dog", 20)).toBe(
      "The quick brown fox",
    );
    expect(excerptFromContent(Array(50).fill("word").join(" ")).length).toBeLessThanOrEqual(160);
    expect(
      excerptFromContent(
        "```js\nconst x = 1;\n```\n# H\n**Bold** *em* [link](u) <p>hi</p>\n\nnext",
      ),
    ).toBe("H Bold em link hi next");
  });
});
