import { afterEach, describe, expect, it, vi } from "bun:test";
import { isLocalE2EMode, resolveLocalR2Path } from "./e2e-local";

describe("isLocalE2EMode", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["", "", "", false],
    ["/tmp/x", "", "", false],
    ["/tmp/x", "yes", "true", false],
    ["/tmp/x", "true", "", false],
    ["/tmp/x", "true", "true", true],
  ])("isLocalE2EMode(%j, %j, %j) -> %s", (dir, skip, runner, expected) => {
    vi.stubEnv("E2E_R2_LOCAL_DIR", dir);
    vi.stubEnv("E2E_SKIP_AUTH", skip);
    vi.stubEnv("E2E_TEST_RUNNER", runner);
    expect(isLocalE2EMode()).toBe(expected);
  });
});

describe("resolveLocalR2Path", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("resolves safe keys under root and allows empty key", () => {
    vi.stubEnv("E2E_R2_LOCAL_DIR", "/tmp/firefly-e2e-r2");
    expect(resolveLocalR2Path("uploads/img.png")).toBe("/tmp/firefly-e2e-r2/uploads/img.png");
    expect(resolveLocalR2Path("")).toBe("/tmp/firefly-e2e-r2");
  });

  it.each([
    ["", "foo.png", "E2E_R2_LOCAL_DIR is not set"],
    ["/tmp/firefly-e2e-r2", "../etc/passwd", "path traversal"],
    ["/tmp/firefly-e2e-r2", "/etc/passwd", "path traversal"],
    ["/tmp/firefly-e2e-r2", "foo\\bar", "path traversal"],
    ["/", "foo", "resolved path escapes local R2 root"],
  ])("rejects dir=%j key=%j with %s", (dir, key, err) => {
    vi.stubEnv("E2E_R2_LOCAL_DIR", dir);
    expect(() => resolveLocalR2Path(key)).toThrow(err);
  });
});
