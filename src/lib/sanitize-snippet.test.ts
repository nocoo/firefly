import { describe, expect, it } from "bun:test";
import { sanitizeSnippet } from "./sanitize-snippet";

describe("sanitizeSnippet", () => {
  it.each([
    ["Hello <mark>World</mark>", "Hello <mark>World</mark>"],
    ['<script>alert("xss")</script>Hello', 'alert("xss")Hello'],
    ["<b>bold</b> <mark>hi</mark>", "bold <mark>hi</mark>"],
    ['<a href="x">link</a>', "link"],
    ["边缘 计算 应用", "边缘计算应用"],
    ["使用 cloudflare 构建", "使用 cloudflare 构建"],
    [
      "使用 cloudflare 构建 <mark>边缘</mark> <mark>计算</mark> 应用",
      "使用 cloudflare 构建<mark>边缘</mark><mark>计算</mark>应用",
    ],
    ["这是 <mark>React</mark> 框架", "这是 <mark>React</mark> 框架"],
    ["中文 <mark>全文</mark> <mark>搜索</mark> 测试", "中文<mark>全文</mark><mark>搜索</mark>测试"],
    ["", ""],
  ])("sanitizes %j", (input, expected) => {
    expect(sanitizeSnippet(input)).toBe(expected);
  });
});
