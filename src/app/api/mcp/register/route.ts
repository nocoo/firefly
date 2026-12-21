import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { createMcpClient } from "@/data/mcp-clients";
import { isLoopbackRedirectUri } from "@/lib/mcp/auth";

export const POST = withApi(async (request) => {
  const body = (await request.json()) as {
    client_name?: string;
    redirect_uris?: string[];
    grant_types?: string[];
  };

  if (!body.client_name || typeof body.client_name !== "string") {
    return errorResponse("client_name is required");
  }
  if (body.client_name.length > 255) {
    return errorResponse("client_name must be 255 characters or less");
  }
  if (!Array.isArray(body.redirect_uris) || body.redirect_uris.length === 0) {
    return errorResponse("redirect_uris must be a non-empty array");
  }
  for (const uri of body.redirect_uris) {
    if (!isLoopbackRedirectUri(uri)) {
      return errorResponse(
        `Invalid redirect_uri: ${uri}. Only loopback addresses (localhost, 127.0.0.1, [::1]) are allowed`,
      );
    }
  }

  const client = await createMcpClient(getDb(), {
    client_name: body.client_name,
    redirect_uris: body.redirect_uris,
    grant_types: body.grant_types ?? ["authorization_code"],
  });

  return jsonResponse(
    {
      client_id: client.client_id,
      client_name: client.client_name,
      redirect_uris: JSON.parse(client.redirect_uris),
      grant_types: JSON.parse(client.grant_types),
      token_endpoint_auth_method: "none",
    },
    201,
  );
});
