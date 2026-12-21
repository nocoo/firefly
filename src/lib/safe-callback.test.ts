import { describe, expect, it } from "bun:test";
import { isSafeCallbackPath, resolveCallbackUrl } from "./safe-callback";

describe("safe-callback", () => {
  it.each(["/admin", "/admin/posts", "/admin/posts?foo=bar"])("accepts safe path %s", (path) => {
    expect(isSafeCallbackPath(path)).toBe(true);
    expect(resolveCallbackUrl(path)).toBe(path);
  });

  it.each([
    "//evil.com",
    "//evil.com/admin",
    "/\\evil.com",
    "https://evil.com/admin",
    "http://evil.com",
    "admin",
    "javascript:alert(1)",
    "",
    undefined,
    null,
    123,
  ])("rejects unsafe callback %j", (raw) => {
    expect(isSafeCallbackPath(raw)).toBe(false);
    expect(resolveCallbackUrl(raw)).toBe("/admin");
  });

  it("rejects non-string array callback and honors custom fallback", () => {
    expect(isSafeCallbackPath(["/admin"])).toBe(false);
    expect(resolveCallbackUrl(["/admin"])).toBe("/admin");
    expect(resolveCallbackUrl("//evil.com", "/login")).toBe("/login");
  });
});
