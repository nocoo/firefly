import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { errorResponse, withApi } from "@/lib/api";
import { auth } from "@/lib/auth";
import { getMcpClientByClientId } from "@/data/mcp-clients";
import { createAuthSession, AUTH_CODE_TTL } from "@/data/mcp-auth-codes";

export const GET = withApi(async (request) => {
  const sp = new URL(request.url).searchParams;
  const [responseType, clientId, redirectUri, codeChallenge, codeChallengeMethod, state] = [
    "response_type",
    "client_id",
    "redirect_uri",
    "code_challenge",
    "code_challenge_method",
    "state",
  ].map((k) => sp.get(k));
  const scope = sp.get("scope") ?? "full";

  if (scope !== "full" && scope !== "author") {
    return errorResponse(`Invalid scope: ${scope}. Must be 'full' or 'author'`);
  }
  if (
    !responseType ||
    !clientId ||
    !redirectUri ||
    !codeChallenge ||
    !codeChallengeMethod ||
    !state
  ) {
    return errorResponse(
      "Missing required parameters: response_type, client_id, redirect_uri, code_challenge, code_challenge_method, state",
    );
  }
  if (responseType !== "code") return errorResponse("response_type must be 'code'");
  if (codeChallengeMethod !== "S256") return errorResponse("code_challenge_method must be 'S256'");

  const db = getDb();
  const client = await getMcpClientByClientId(db, clientId);
  if (!client) return errorResponse("Unknown client_id", 401);
  if (!(JSON.parse(client.redirect_uris) as string[]).includes(redirectUri)) {
    return errorResponse("redirect_uri does not match any registered URIs");
  }

  await createAuthSession(db, {
    state,
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: codeChallengeMethod,
    scope,
    expires_at: Math.floor(Date.now() / 1000) + AUTH_CODE_TTL,
  });

  const siteUrl = process.env.AUTH_URL ?? "http://localhost:3000";
  const callbackUrl = `${siteUrl}/api/mcp/callback?state=${encodeURIComponent(state)}`;
  return NextResponse.redirect(
    (await auth())?.user?.email
      ? callbackUrl
      : `${siteUrl}/login?callbackUrl=${encodeURIComponent(callbackUrl)}`,
  );
});
