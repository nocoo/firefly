import { afterEach, describe, expect, it, vi } from "bun:test";
import { isE2EMode, isEmailAllowed } from "./auth-utils";

describe("auth-utils", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["admin@example.com", "admin@example.com", true],
    ["Admin@Example.COM", "admin@example.com", true],
    ["  a@test.com , , b@test.com, ", "b@test.com", true],
    ["a@test.com,,b@test.com,", "", false],
    ["admin@example.com", "hacker@evil.com", false],
    ["", "anyone@example.com", false],
    [undefined, "anyone@example.com", false],
  ])("isEmailAllowed with env=%j email=%j -> %s", (env, email, expected) => {
    if (env === undefined) {
      vi.stubEnv("AUTH_ALLOWED_EMAILS", "");
      delete process.env.AUTH_ALLOWED_EMAILS;
    } else {
      vi.stubEnv("AUTH_ALLOWED_EMAILS", env);
    }
    expect(isEmailAllowed(email)).toBe(expected);
  });

  it.each([
    ["true", "true", "development", true],
    ["true", "true", "production", true],
    ["true", "", "development", false],
    ["", "true", "development", false],
    ["1", "true", "development", false],
  ])("isE2EMode(%j, %j, %j) -> %s", (skip, runner, nodeEnv, expected) => {
    vi.stubEnv("E2E_SKIP_AUTH", skip);
    vi.stubEnv("E2E_TEST_RUNNER", runner);
    vi.stubEnv("NODE_ENV", nodeEnv);
    expect(isE2EMode()).toBe(expected);
  });
});
