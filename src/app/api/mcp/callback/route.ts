import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { errorResponse, withApi } from "@/lib/api";
import { auth, isEmailAllowed } from "@/lib/auth";
import { getAuthSessionByState, upgradeAuthSession } from "@/data/mcp-auth-codes";

export const GET = withApi(async (request) => {
  const state = new URL(request.url).searchParams.get("state");
  if (!state) return errorResponse("Missing state parameter");

  const session = await auth();
  if (!session?.user?.email) return errorResponse("Authentication required", 401);
  if (!isEmailAllowed(session.user.email)) return errorResponse("Email not authorized", 403);

  const db = getDb();
  const authSession = await getAuthSessionByState(db, state);
  if (!authSession) return errorResponse("Invalid or expired authorization session");

  const code = randomBytes(32).toString("hex");
  const upgraded = await upgradeAuthSession(db, state, code, session.user.email);
  if (!upgraded) return errorResponse("Authorization session already used or expired");

  const redirectUrl = new URL(authSession.redirect_uri);
  redirectUrl.searchParams.set("code", code);
  redirectUrl.searchParams.set("state", state);
  return NextResponse.redirect(redirectUrl.toString());
});
