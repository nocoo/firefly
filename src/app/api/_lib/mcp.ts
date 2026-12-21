import type { Db } from "@/lib/db";
import {
  generateAccessToken,
  generateRefreshToken,
  sha256,
  createMcpToken,
} from "@/data/mcp-tokens";
import { getMcpClientByClientId } from "@/data/mcp-clients";
import type { McpTokenScope } from "@/models/types";

export const VALID_MCP_SCOPES: McpTokenScope[] = ["full", "author"];

export async function issueMcpTokenPair(
  db: Db,
  params: {
    clientId: string;
    userEmail: string;
    scope: McpTokenScope;
    clientName?: string | null;
  },
) {
  const accessToken = generateAccessToken();
  const refreshToken = generateRefreshToken();
  const [accessHash, refreshHash] = await Promise.all([sha256(accessToken), sha256(refreshToken)]);

  let clientName = params.clientName;
  if (!clientName) {
    clientName = (await getMcpClientByClientId(db, params.clientId))?.client_name;
  }

  const token = await createMcpToken(db, {
    access_token_hash: accessHash,
    access_token_preview: accessToken.slice(0, 16),
    refresh_token_hash: refreshHash,
    client_id: params.clientId,
    user_email: params.userEmail,
    scope: params.scope,
    ...(clientName ? { client_name: clientName } : {}),
  });

  return { token, accessToken, refreshToken };
}
