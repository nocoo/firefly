import { describe, expect, it } from "bun:test";
import { escapeXml } from "./xml";

describe("escapeXml", () => {
  it.each([
    ["foo & bar", "foo &amp; bar"],
    ["<tag>", "&lt;tag&gt;"],
    ['say "hello"', "say &quot;hello&quot;"],
    ["it's", "it&apos;s"],
    ["hello world", "hello world"],
    ["", ""],
    [
      `<a href="x" title='y'>A & B</a>`,
      "&lt;a href=&quot;x&quot; title=&apos;y&apos;&gt;A &amp; B&lt;/a&gt;",
    ],
  ])("escapeXml(%j)", (input, expected) => {
    expect(escapeXml(input)).toBe(expected);
  });
});
