import { describe, expect, it } from "bun:test";
import { slugify } from "@/models/post";
import { formatSlugError, validateSlug } from "./slug-validation";

const empty = new Set<string>();

describe("slug-validation", () => {
  it.each([
    "hello",
    "hello-world",
    "post-2026-03-27",
    "a",
    "我的博客文章",
    "hello-世界",
    "分类-1",
    "  hello  ",
  ])("accepts valid slug %j", (slug) => {
    expect(validateSlug(slug, empty)).toBeNull();
  });

  it("agrees with slugify() outputs", () => {
    for (const s of ["Hello World", "我的博客文章", "Hello 世界 Post", "  multiple   spaces  "]) {
      expect(validateSlug(slugify(s), empty)).toBeNull();
    }
  });

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["Hello", "format"],
    ["hello_world", "format"],
    ["hello world", "format"],
    ["-hello", "format"],
    ["hello-", "format"],
    ["hello--world", "format"],
    ["hello.world", "format"],
    ["hello!world", "format"],
    ["a".repeat(81), "too-long"],
  ] as const)("rejects %j as %s", (input, kind) => {
    expect(validateSlug(input, empty)?.kind).toBe(kind);
  });

  it("detects duplicates and formats all error kinds", () => {
    const existing = new Set(["foo", "bar"]);
    expect(validateSlug("foo", existing)?.kind).toBe("duplicate");
    expect(validateSlug("baz", existing)).toBeNull();
    expect(formatSlugError({ kind: "empty" })).toContain("空");
    expect(formatSlugError({ kind: "format" })).toContain("别名");
    expect(formatSlugError({ kind: "too-long", max: 80 })).toContain("80");
    expect(formatSlugError({ kind: "duplicate" })).toContain("已存在");
  });
});
