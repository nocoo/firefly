import { describe, expect, it } from "bun:test";
import {
  cacheControlForPublicApiGet,
  hasAuthSessionCookie,
  PUBLIC_CONTENT_CACHE_CONTROL,
  shouldCachePublicHtmlRequest,
} from "./public-http-cache";

describe("public-http-cache", () => {
  it.each([
    [null, false],
    ["theme=dark", false],
    ["__Secure-authjs.session-token=abc; theme=dark", true],
  ])("hasAuthSessionCookie(%j) -> %s", (cookie, expected) => {
    expect(hasAuthSessionCookie(cookie)).toBe(expected);
  });

  it.each([
    ["/", "GET", null, true],
    ["/2024/01/example", "GET", null, true],
    ["/admin", "GET", null, false],
    ["/login", "GET", null, false],
    ["/preview/1", "GET", null, false],
    ["/_next/static/a", "GET", null, false],
    ["/", "GET", "authjs.session-token=x", false],
    ["/", "POST", null, false],
    ["/api/posts", "GET", null, false],
    ["/favicon.ico", "GET", null, false],
  ])("shouldCachePublicHtmlRequest(%s, %s, %j) -> %s", (path, method, cookie, expected) => {
    expect(shouldCachePublicHtmlRequest(path, method, cookie)).toBe(expected);
  });

  it.each([
    ["/api/live", "GET", null],
    ["/api/admin/posts", "GET", null],
    ["/api/posts/hello", "GET", PUBLIC_CONTENT_CACHE_CONTROL],
    ["/api/posts", "GET", PUBLIC_CONTENT_CACHE_CONTROL],
    ["/feed.xml", "GET", PUBLIC_CONTENT_CACHE_CONTROL],
    ["/api/posts", "POST", null],
  ])("cacheControlForPublicApiGet(%s, %s)", (path, method, expected) => {
    expect(cacheControlForPublicApiGet(path, method)).toBe(expected);
  });
});
