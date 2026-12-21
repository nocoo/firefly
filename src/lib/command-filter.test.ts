import { describe, expect, it } from "bun:test";
import { filterCommandsByQuery } from "./command-filter";

const commands = [
  { label: "Dashboard", keywords: ["dashboard", "概览"] },
  { label: "文章", keywords: ["posts", "articles"] },
  { label: "Media Library", keywords: ["media", "图片"] },
];

describe("filterCommandsByQuery", () => {
  it("returns a fresh copy on empty query", () => {
    expect(filterCommandsByQuery(commands, "")).toEqual(commands);
    expect(filterCommandsByQuery(commands, "   ")).toEqual(commands);
    expect(filterCommandsByQuery(commands, "")).not.toBe(commands);
  });

  it.each([
    ["DASH", ["Dashboard"]],
    ["media", ["Media Library"]],
    ["posts", ["文章"]],
    ["图片", ["Media Library"]],
    ["a", ["Dashboard", "文章", "Media Library"]],
    ["xyz-no-match", []],
  ])("filters by %j preserving order", (query, expected) => {
    expect(filterCommandsByQuery(commands, query).map((c) => c.label)).toEqual(expected);
  });
});
