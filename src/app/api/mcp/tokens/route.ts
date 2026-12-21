import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { listMcpTokens, deleteRevokedTokens, countRevokedTokens } from "@/data/mcp-tokens";
import { createMcpClient } from "@/data/mcp-clients";
import type { McpTokenScope } from "@/models/types";
import { VALID_MCP_SCOPES, issueMcpTokenPair } from "@/app/api/_lib/mcp";

export const GET = withApi(
  async (request, { session }) => {
    if (!session?.user?.email) return errorResponse("Unauthorized", 401);
    const db = getDb();
    if (new URL(request.url).searchParams.get("revoked_count") === "true") {
      return jsonResponse({ revoked_count: await countRevokedTokens(db) });
    }
    return jsonResponse(await listMcpTokens(db));
  },
  { auth: "session" },
);

export const POST = withApi(
  async (request, { session }) => {
    if (!session?.user?.email) return errorResponse("Unauthorized", 401);
    const body = (await request.json()) as { client_name?: string; scope?: string };
    if (!body.client_name || typeof body.client_name !== "string") {
      return errorResponse("client_name is required");
    }

    let scope: McpTokenScope = "full";
    if (body.scope !== undefined) {
      if (!VALID_MCP_SCOPES.includes(body.scope as McpTokenScope)) {
        return errorResponse(`Invalid scope. Must be one of: ${VALID_MCP_SCOPES.join(", ")}`);
      }
      scope = body.scope as McpTokenScope;
    }

    const db = getDb();
    const client = await createMcpClient(db, {
      client_name: body.client_name,
      redirect_uris: ["http://localhost:0/callback"],
      grant_types: ["authorization_code"],
    });
    const { token, accessToken, refreshToken } = await issueMcpTokenPair(db, {
      clientId: client.client_id,
      userEmail: session.user.email,
      scope,
      clientName: body.client_name,
    });

    return jsonResponse(
      {
        id: token.id,
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: "Bearer",
        scope: token.scope,
        client_name: token.client_name,
      },
      201,
    );
  },
  { auth: "session" },
);

export const DELETE = withApi(
  async (_req, { session }) => {
    if (!session?.user?.email) return errorResponse("Unauthorized", 401);
    return jsonResponse({ success: true, deleted: await deleteRevokedTokens(getDb()) });
  },
  { auth: "session" },
);
