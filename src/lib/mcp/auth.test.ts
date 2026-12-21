import { beforeEach, describe, expect, it, vi } from "bun:test";
import { createMockDb } from "@/data/core/test-utils";
import type { Db } from "@/lib/db";
import type { McpToken } from "@/models/types";
import * as auth from "./auth";

vi.mock("@/data/mcp-tokens", () => ({
  getValidTokenByHash: vi.fn(),
  updateLastUsed: vi.fn().mockResolvedValue(undefined),
  sha256: vi.fn(async (input: string) => `hashed_${input}`),
}));

import { getValidTokenByHash, updateLastUsed } from "@/data/mcp-tokens";

const sampleToken = {
  id: "tok-1",
  access_token_hash: "hashed_firefly_at_abc",
  access_token_preview: "firefly_at_preview_fixture",
  refresh_token_hash: "hashed_rt",
  client_id: "firefly_mcp_01HQ",
  user_email: "admin@example.com",
  scope: "full",
  client_name: "Claude Code",
  last_used_at: null,
  revoked: 0,
  revoked_at: null,
  created_at: 1700000000,
} satisfies McpToken;

describe("MCP auth & OAuth helpers", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
    vi.mocked(getValidTokenByHash).mockReset();
    vi.mocked(updateLastUsed).mockReset().mockResolvedValue(undefined);
  });

  it("extracts bearer tokens and validates MCP tokens", async () => {
    for (const h of ["Bearer abc123", "bearer abc123", "BEARER abc123"])
      expect(auth.extractBearerToken(h)).toBe("abc123");
    for (const h of [null, "", "Basic abc123", "Bearer ", "Bearer"])
      expect(auth.extractBearerToken(h)).toBeNull();

    vi.mocked(getValidTokenByHash).mockResolvedValue(null);
    const unauth = { valid: false as const, status: 401, error: "Invalid or missing token" };
    for (const h of [null, "Basic abc", "Bearer bad_token"])
      expect(await auth.validateMcpToken(db, h)).toEqual(unauth);

    vi.mocked(getValidTokenByHash).mockResolvedValue(sampleToken);
    vi.mocked(updateLastUsed).mockRejectedValueOnce(new Error("db down"));
    expect(await auth.validateMcpToken(db, "Bearer my_token")).toEqual({
      valid: true,
      token: sampleToken,
    });
    expect(getValidTokenByHash).toHaveBeenCalledWith(db, "hashed_my_token");
    await vi.waitFor(() => expect(updateLastUsed).toHaveBeenCalledWith(db, "tok-1"));
  });

  it("validates origins, PKCE S256, loopback redirect URIs, and OAuth metadata", async () => {
    const site = "https://example.com";
    const okOrigins = [
      null,
      site,
      "http://localhost:8080",
      "http://127.0.0.1:3000",
      "http://[::1]:8080",
      "vscode-file://vscode-app",
      "electron://app",
      "tauri://localhost",
    ];
    for (const o of okOrigins) expect(auth.validateOrigin(o, site)).toBeNull();
    expect(auth.validateOrigin("http://localhost", "not-a-valid-site-url")).toBeNull();

    const badOrigins =
      "https://evil.com|http://localhost.evil.com|http://127.0.0.1.evil.com|https://localhost:3000|not-a-url";
    const forbidden = { valid: false as const, status: 403, error: "Origin not allowed" };
    for (const o of badOrigins.split("|")) expect(auth.validateOrigin(o, site)).toEqual(forbidden);

    const chal = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    expect(await auth.verifyPkceS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", chal)).toBe(
      true,
    );
    expect(await auth.verifyPkceS256("wrong-verifier", chal)).toBe(false);
    expect(await auth.verifyPkceS256("", "not-empty")).toBe(false);

    const okUris =
      "http://localhost/callback|http://localhost:8080/callback|http://127.0.0.1:9090/cb|http://[::1]:8080/cb";
    const badUris =
      "https://localhost/callback|http://evil.com/callback|https://example.com/cb|vscode://callback|not-a-url|";
    for (const u of okUris.split("|")) expect(auth.isLoopbackRedirectUri(u)).toBe(true);
    for (const u of badUris.split("|")) expect(auth.isLoopbackRedirectUri(u)).toBe(false);

    expect(auth.getOAuthMetadata(site)).toEqual({
      issuer: site,
      authorization_endpoint: `${site}/api/mcp/authorize`,
      token_endpoint: `${site}/api/mcp/token`,
      registration_endpoint: `${site}/api/mcp/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["full", "author"],
    });
  });
});
