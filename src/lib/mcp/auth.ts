import { createHash } from "node:crypto";
import { getValidTokenByHash, sha256, updateLastUsed } from "@/data/mcp-tokens";
import type { Db } from "@/lib/db";
import type { McpToken } from "@/models/types";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const verifyPkceS256 = async (codeVerifier: string, codeChallenge: string) =>
  createHash("sha256").update(codeVerifier).digest("base64url") === codeChallenge;

export const isLoopbackUrl = (url: URL): boolean =>
  url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);

export function isLoopbackRedirectUri(uri: string): boolean {
  try {
    return isLoopbackUrl(new URL(uri));
  } catch {
    return false;
  }
}

export const getOAuthMetadata = (issuer: string) => ({
  issuer,
  authorization_endpoint: `${issuer}/api/mcp/authorize`,
  token_endpoint: `${issuer}/api/mcp/token`,
  registration_endpoint: `${issuer}/api/mcp/register`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["full", "author"],
});

export type McpAuthResult = { valid: true; token: McpToken };
export type McpAuthError = { valid: false; status: number; error: string };
export type McpAuthOutcome = McpAuthResult | McpAuthError;

const authError = (status: number, error: string): McpAuthError => ({
  valid: false,
  status,
  error,
});

export const extractBearerToken = (authHeader: string | null): string | null =>
  authHeader?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;

export async function validateMcpToken(db: Db, authHeader: string | null): Promise<McpAuthOutcome> {
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) return authError(401, "Invalid or missing token");

  const token = await getValidTokenByHash(db, await sha256(bearerToken));
  if (!token) return authError(401, "Invalid or missing token");

  updateLastUsed(db, token.id).catch(() => undefined);
  return { valid: true, token };
}

export function validateOrigin(origin: string | null, siteUrl: string): McpAuthError | null {
  if (!origin) return null;

  try {
    if (origin === new URL(siteUrl).origin) return null;
  } catch {
    // Ignore invalid siteUrl
  }

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return authError(403, "Origin not allowed");
  }

  // Non-web protocols (vscode-file://, electron://, tauri://) come from desktop clients and cannot DNS-rebind.
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (isLoopbackUrl(parsed)) return null;

  return authError(403, "Origin not allowed");
}
