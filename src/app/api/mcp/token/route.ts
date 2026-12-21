import { getDb } from "@/lib/db";
import { jsonResponse, withApi } from "@/lib/api";
import { verifyPkceS256 } from "@/lib/mcp/auth";
import { getAuthCodeByCode, consumeAuthCode } from "@/data/mcp-auth-codes";
import { sha256, revokeTokensByClientId, getValidTokenByRefreshHash } from "@/data/mcp-tokens";
import type { McpTokenScope } from "@/models/types";
import { issueMcpTokenPair } from "@/app/api/_lib/mcp";

const oauthError = (error: string, error_description: string) =>
  jsonResponse({ error, error_description }, 400);

async function respondWithPair(
  db: ReturnType<typeof getDb>,
  params: { clientId: string; userEmail: string; scope: McpTokenScope; clientName?: string | null },
) {
  const { accessToken, refreshToken } = await issueMcpTokenPair(db, params);
  return jsonResponse({
    access_token: accessToken,
    token_type: "Bearer",
    refresh_token: refreshToken,
    scope: params.scope,
  });
}

async function handleAuthCode(body: FormData) {
  const [code, redirectUri, clientId, codeVerifier] = [
    "code",
    "redirect_uri",
    "client_id",
    "code_verifier",
  ].map((k) => body.get(k) as string | null);
  if (!code || !redirectUri || !clientId || !codeVerifier) {
    return oauthError(
      "invalid_request",
      "Missing required fields: code, redirect_uri, client_id, code_verifier",
    );
  }

  const db = getDb();
  const authCode = await getAuthCodeByCode(db, code);
  if (!authCode)
    return oauthError(
      "invalid_grant",
      "Authorization code is invalid, expired, or already consumed",
    );
  if (authCode.client_id !== clientId)
    return oauthError("invalid_grant", "client_id does not match");
  if (authCode.redirect_uri !== redirectUri)
    return oauthError("invalid_grant", "redirect_uri does not match");
  if (!(await verifyPkceS256(codeVerifier, authCode.code_challenge))) {
    return oauthError("invalid_grant", "PKCE verification failed");
  }
  if (!(await consumeAuthCode(db, code))) {
    return oauthError("invalid_grant", "Authorization code already consumed (race condition)");
  }
  if (!authCode.user_email)
    return oauthError("server_error", "Authorization code missing user email");

  await revokeTokensByClientId(db, clientId, authCode.user_email);
  return respondWithPair(db, {
    clientId,
    userEmail: authCode.user_email,
    scope: authCode.scope === "author" ? "author" : "full",
    clientName: authCode.client_id,
  });
}

async function handleRefresh(body: FormData) {
  const refreshToken = body.get("refresh_token") as string | null;
  const clientId = body.get("client_id") as string | null;
  if (!refreshToken || !clientId) {
    return oauthError("invalid_request", "Missing required fields: refresh_token, client_id");
  }

  const db = getDb();
  const existing = await getValidTokenByRefreshHash(db, await sha256(refreshToken));
  if (!existing) return oauthError("invalid_grant", "Refresh token is invalid or revoked");
  if (existing.client_id !== clientId)
    return oauthError("invalid_grant", "client_id does not match");

  await revokeTokensByClientId(db, clientId, existing.user_email);
  return respondWithPair(db, {
    clientId,
    userEmail: existing.user_email,
    scope: existing.scope,
    clientName: existing.client_name,
  });
}

export const POST = withApi(async (request) => {
  const body = await request.formData();
  const grantType = body.get("grant_type") as string | null;
  if (!grantType) return oauthError("invalid_request", "grant_type is required");
  if (grantType === "authorization_code") return handleAuthCode(body);
  if (grantType === "refresh_token") return handleRefresh(body);
  return oauthError("unsupported_grant_type", `Unsupported grant_type: ${grantType}`);
});
