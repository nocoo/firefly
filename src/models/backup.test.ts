import { afterEach, describe, expect, it, vi } from "bun:test";
import {
  buildBackyTag,
  formatFileSize,
  formatTimeAgo,
  getBackyEnvironment,
  isValidWebhookUrl,
  maskApiKey,
  validateBackyConfig,
} from "./backup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("backup model", () => {
  it.each([
    ["https://example.com/hook", true],
    ["http://localhost:3000/hook", true],
    ["", false],
    ["not-a-url", false],
    ["ftp://example.com", false],
  ])("isValidWebhookUrl(%j) -> %s", (url, expected) => {
    expect(isValidWebhookUrl(url)).toBe(expected);
  });

  it.each([
    [{ webhookUrl: "https://ex.com", apiKey: "k" }, true, { valid: true }],
    [{ apiKey: "k" }, true, { valid: false, error: "Webhook URL is required" }],
    [{ webhookUrl: "  ", apiKey: "k" }, true, { valid: false, error: "Webhook URL is required" }],
    [
      { webhookUrl: "bad", apiKey: "k" },
      true,
      { valid: false, error: "Webhook URL is not a valid URL" },
    ],
    [{ webhookUrl: "https://ex.com" }, true, { valid: false, error: "API Key is required" }],
    [
      { webhookUrl: "https://ex.com", apiKey: "  " },
      true,
      { valid: false, error: "API Key is required" },
    ],
    [{ webhookUrl: "https://ex.com" }, false, { valid: true }],
    [{ webhookUrl: "bad" }, false, { valid: false, error: "Webhook URL is not a valid URL" }],
  ])("validateBackyConfig(%j, %s)", (cfg, requireKey, expected) => {
    expect(validateBackyConfig(cfg, requireKey)).toEqual(expected as never);
  });

  it.each([
    ["", ""],
    ["short", "\u2022\u2022\u2022\u2022\u2022"],
    ["1234567890", "1234\u2022\u20227890"],
  ])("maskApiKey(%j) -> %j", (key, expected) => {
    expect(maskApiKey(key)).toBe(expected);
  });

  it.each([
    ["production", "prod"],
    ["development", "dev"],
    ["test", "dev"],
  ])("getBackyEnvironment NODE_ENV=%s -> %s", (env, expected) => {
    vi.stubEnv("NODE_ENV", env);
    expect(getBackyEnvironment()).toBe(expected as "prod" | "dev");
  });

  it("buildBackyTag uses explicit date or current UTC timestamp", () => {
    expect(
      buildBackyTag("1.4.0", { posts: 42, categories: 5, tags: 12 }, "a7x2", "2026-03-26T14-30-05"),
    ).toBe("v1.4.0-2026-03-26T14-30-05-a7x2-42post-5cat-12tag");

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-26T14:30:05Z"));
    expect(buildBackyTag("1.4.0", { posts: 1, categories: 2, tags: 3 }, "b8z3")).toBe(
      "v1.4.0-2026-03-26T14-30-05-b8z3-1post-2cat-3tag",
    );
  });

  it.each([
    [0, "0 B"],
    [500, "500 B"],
    [1024, "1.0 KB"],
    [1536, "1.5 KB"],
    [2.5 * 1024 * 1024, "2.5 MB"],
  ])("formatFileSize(%i) -> %s", (bytes, expected) => {
    expect(formatFileSize(bytes)).toBe(expected);
  });

  it.each([
    [0, "just now"],
    [5 * 60_000, "5m ago"],
    [3 * 3_600_000, "3h ago"],
    [2 * 86_400_000, "2d ago"],
    [60 * 86_400_000, "2mo ago"],
  ])("formatTimeAgo(-%ims) -> %s", (offset, expected) => {
    expect(formatTimeAgo(new Date(Date.now() - offset).toISOString())).toBe(expected);
  });
});
