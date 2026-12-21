import { describe, expect, it } from "bun:test";
import { buildSetClauses, nowEpoch } from "./sql";

describe("nowEpoch", () => {
  it("returns current unix epoch seconds as an integer", () => {
    const before = Math.floor(Date.now() / 1000);
    const value = nowEpoch();
    const after = Math.floor(Date.now() / 1000);
    expect(Number.isInteger(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(before);
    expect(value).toBeLessThanOrEqual(after);
  });
});

describe("buildSetClauses", () => {
  const fieldMap = {
    name: "name",
    slug: "slug",
    description: "description",
    sortOrder: "sort_order",
  };

  it.each([
    ["empty input", {}, [], []],
    ["all undefined", { name: undefined, slug: undefined }, [], []],
    ["single field", { name: "Hello" }, ["name = ?"], ["Hello"]],
    ["null value", { description: null }, ["description = ?"], [null]],
    ["unknown keys skipped", { name: "Hi", unknownField: "x" }, ["name = ?"], ["Hi"]],
    [
      "all mapped fields without updated_at",
      { name: "Up", slug: "up", description: null, sortOrder: 5 },
      ["name = ?", "slug = ?", "description = ?", "sort_order = ?"],
      ["Up", "up", null, 5],
    ],
  ])("%s", (_label, input, setClauses, params) => {
    expect(buildSetClauses(input, fieldMap)).toEqual({ setClauses, params });
  });
});
