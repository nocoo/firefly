import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "bun:test";
import { verifyDeployment } from "./verify-deployment.mjs";

const sourceSha = "a".repeat(40);
const digest = `sha256:${"b".repeat(64)}`;
const manifest = (overrides = {}) =>
  JSON.stringify([
    { service: "web", image: "ghcr.io/nocoo/firefly", digest, sourceSha, ...overrides },
  ]);
const expectedVersion = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
const workflow = readFileSync(
  new URL("../.github/workflows/pipeline.yml", import.meta.url),
  "utf8",
);
const marker = "jp4";

const opts = (overrides: Record<string, unknown> = {}) =>
  ({ phase: "precutover", sourceSha, imageManifest: manifest(), ...overrides }) as Parameters<
    typeof verifyDeployment
  >[0];
const prodOpts = (overrides: Record<string, unknown> = {}) =>
  opts({
    phase: "production",
    target: "https://lizheng.blog",
    originMarker: marker,
    sleep: vi.fn(),
    ...overrides,
  });

const validBody = {
  status: "ok",
  component: "firefly",
  version: expectedVersion,
  database: { connected: true },
};
const validHeaders = { "x-firefly-origin": marker, "Cache-Control": "no-store" };

describe("deployment verification", () => {
  it("precutover verifies only the release manifest and never calls the public origin", async () => {
    const fetchImpl = vi.fn();
    await expect(
      verifyDeployment(opts({ target: "https://lizheng.blog", fetchImpl })),
    ).resolves.toContain(`${sourceSha}; public origin was not contacted`);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [{ phase: undefined }, "DEPLOY_PHASE"],
    [{ sourceSha: "main" }, "full commit SHA"],
    [{ imageManifest: "{}" }, "exactly one"],
    [{ imageManifest: manifest({ digest: "latest" }) }, "release manifest"],
    [{ imageManifest: manifest({ sourceSha: "c".repeat(40) }) }, "release manifest"],
    [{ phase: "production", target: "https://example.com" }, "DEPLOY_ORIGIN_MARKER"],
    [{ phase: "production", originMarker: "" }, "DEPLOY_ORIGIN_MARKER"],
    [{ phase: "production", originMarker: marker }, "DEPLOY_URL is required"],
    [
      { phase: "production", target: "http://localhost", originMarker: marker },
      "canonical https://lizheng.blog",
    ],
    [
      { phase: "production", target: "https://lizheng.blog/old", originMarker: marker },
      "without a path",
    ],
  ])("fails closed for invalid config %o", async (overrides, expected) => {
    const fetchImpl = vi.fn();
    await expect(verifyDeployment(opts({ ...overrides, fetchImpl }))).rejects.toThrow(expected);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("pins private checks in pipeline.yml to host, HTTPS, version, no redirects, and no-store", () => {
    for (const needle of [
      "class NoRedirect(urllib.request.HTTPRedirectHandler):",
      "opener = urllib.request.build_opener(NoRedirect())",
      "'Host': 'lizheng.blog'",
      "'X-Forwarded-Proto': 'https'",
      "headers.get('Cache-Control') == 'no-store'",
      "live.get('version') != version",
      "JSON.parse(require('fs').readFileSync('/app/package.json')).version",
    ]) {
      expect(workflow).toContain(needle);
    }
  });

  it("rejects redirects rather than accepting an unexpected production origin", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("redirect mode is error"));
    await expect(verifyDeployment(prodOpts({ fetchImpl }))).rejects.toThrow(
      "request to /api/live failed",
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      new URL("https://lizheng.blog/api/live"),
      expect.objectContaining({ redirect: "error" }),
    );
  });

  it("accepts matching identity, exact package version, and live database health", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(validBody), { status: 200, headers: validHeaders }),
      );
    const msg = await verifyDeployment(prodOpts({ fetchImpl }));
    expect(msg).toContain(`Production origin verified: ${marker}`);
    expect(msg).toContain(`Firefly ${expectedVersion}`);
    expect(fetchImpl).toHaveBeenCalledWith(
      new URL("https://lizheng.blog/api/live"),
      expect.objectContaining({ redirect: "error" }),
    );
  });

  it.each([
    { body: { ...validBody, version: "0.0.0" }, headers: validHeaders, status: 200 },
    { body: { ...validBody, database: { connected: false } }, headers: validHeaders, status: 200 },
    { body: { ...validBody, component: "other" }, headers: validHeaders, status: 200 },
    { body: { ...validBody, status: "error" }, headers: validHeaders, status: 200 },
    { body: validBody, headers: { ...validHeaders, "x-firefly-origin": "jp2" }, status: 200 },
    { body: validBody, headers: { ...validHeaders, "x-firefly-origin": "railway" }, status: 200 },
    {
      body: validBody,
      headers: { ...validHeaders, "Cache-Control": "public, max-age=0" },
      status: 200,
    },
    { body: validBody, headers: validHeaders, status: 503 },
  ])("retries and rejects mismatched /api/live variant %o", async (variant) => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(variant.body), {
          status: variant.status,
          headers: variant.headers,
        }),
      ),
    );
    await expect(verifyDeployment(prodOpts({ fetchImpl }))).rejects.toThrow(
      `did not prove ${marker} origin`,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });
});
