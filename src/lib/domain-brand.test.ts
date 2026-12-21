import { describe, expect, it } from "bun:test";
import { getDisplayDomain, getDomainBrand } from "./domain-brand";

describe("domain-brand", () => {
  it.each([
    ["github.com", "GitHub", "#24292f"],
    ["www.github.com", "GitHub", "#24292f"],
    ["x.com", "X", "#000000"],
    ["twitter.com", "Twitter", "#1da1f2"],
    ["youtube.com", "YouTube", "#ff0000"],
    ["www.youtube.com", "YouTube", "#ff0000"],
  ])("getDomainBrand(%s) -> %s", (host, label, color) => {
    expect(getDomainBrand(host)).toMatchObject({ label, color });
  });

  it("returns undefined for unknown domains", () => {
    expect(getDomainBrand("unknown.example.com")).toBeUndefined();
  });

  it.each([
    ["https://github.com/foo/bar", "github.com"],
    ["https://www.example.com/page", "example.com"],
    ["https://example.com:8080/path", "example.com"],
    ["not-a-url", "not-a-url"],
  ])("getDisplayDomain(%s) -> %s", (url, expected) => {
    expect(getDisplayDomain(url)).toBe(expected);
  });
});
