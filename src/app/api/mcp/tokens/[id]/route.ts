import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { revokeToken, deleteMcpToken, updateTokenScope } from "@/data/mcp-tokens";
import type { McpTokenScope } from "@/models/types";
import { VALID_MCP_SCOPES } from "@/app/api/_lib/mcp";

type Params = { id: string };

export const PATCH = withApi<Params>(
  async (request, { params }) => {
    const body = (await request.json()) as { scope?: string };
    if (!body.scope || !VALID_MCP_SCOPES.includes(body.scope as McpTokenScope)) {
      return errorResponse(`Invalid scope. Must be one of: ${VALID_MCP_SCOPES.join(", ")}`);
    }
    const updated = await updateTokenScope(getDb(), (await params).id, body.scope as McpTokenScope);
    if (!updated) return errorResponse("Token not found or already revoked", 404);
    return jsonResponse({ success: true, scope: body.scope });
  },
  { auth: "session" },
);

export const DELETE = withApi<Params>(
  async (request, { params }) => {
    const { id } = await params;
    const action = new URL(request.url).searchParams.get("action");
    const db = getDb();

    if (action === "delete") {
      if (!(await deleteMcpToken(db, id))) {
        return errorResponse("Token not found or not revoked", 404);
      }
      return jsonResponse({ success: true, action: "deleted" });
    }

    if (!(await revokeToken(db, id))) {
      return errorResponse("Token not found or already revoked", 404);
    }
    return jsonResponse({ success: true, action: "revoked" });
  },
  { auth: "session" },
);
