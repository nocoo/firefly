import { readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";

const configSource = readFileSync("./next.config.ts", "utf-8");

describe("CSP policy (next.config.ts)", () => {
  it("enforces production CSP guards and E2E-only local IP opt-in", () => {
    expect(configSource).not.toMatch(/'unsafe-eval'/);
    expect(configSource).toContain("frame-ancestors 'none'");
    expect(configSource).toContain("base-uri 'self'");
    expect(configSource).toMatch(/NODE_ENV.*production/);
    expect(configSource).toContain(
      'dangerouslyAllowLocalIP: process.env.E2E_TEST_RUNNER === "true"',
    );
  });
});
