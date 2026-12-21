import { createHash, randomBytes } from "node:crypto";
import type { Db } from "@/lib/db";
import type { McpToken, McpTokenScope } from "@/models/types";
import { nowEpoch } from "@/data/core/sql";

export interface CreateMcpTokenInput {
  access_token_hash: string;
  access_token_preview: string;
  refresh_token_hash: string;
  client_id: string;
  user_email: string;
  scope?: McpTokenScope;
  client_name?: string;
}

export async function sha256(input: string): Promise<string> {
  return createHash("sha256").update(input).digest("hex");
}

export function generateAccessToken(): string {
  return `firefly_at_${randomBytes(24).toString("hex")}`;
}

export function generateRefreshToken(): string {
  return `firefly_rt_${randomBytes(24).toString("hex")}`;
}

export async function createMcpToken(db: Db, input: CreateMcpTokenInput): Promise<McpToken> {
  const id = crypto.randomUUID();
  await db.execute(
    `INSERT INTO mcp_tokens
      (id, access_token_hash, access_token_preview, refresh_token_hash,
       client_id, user_email, scope, client_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.access_token_hash,
      input.access_token_preview,
      input.refresh_token_hash,
      input.client_id,
      input.user_email,
      input.scope ?? "full",
      input.client_name ?? null,
      nowEpoch(),
    ],
  );
  const token = await db.firstOrNull<McpToken>("SELECT * FROM mcp_tokens WHERE id = ?", [id]);
  if (!token) throw new Error(`Failed to retrieve mcp_token ${id} after creation`);
  return token;
}

export function getValidTokenByHash(db: Db, accessTokenHash: string): Promise<McpToken | null> {
  return db.firstOrNull<McpToken>(
    "SELECT * FROM mcp_tokens WHERE access_token_hash = ? AND revoked = 0",
    [accessTokenHash],
  );
}

export function getValidTokenByRefreshHash(
  db: Db,
  refreshTokenHash: string,
): Promise<McpToken | null> {
  return db.firstOrNull<McpToken>(
    "SELECT * FROM mcp_tokens WHERE refresh_token_hash = ? AND revoked = 0",
    [refreshTokenHash],
  );
}

export async function updateLastUsed(db: Db, id: string): Promise<void> {
  await db.execute("UPDATE mcp_tokens SET last_used_at = ? WHERE id = ?", [nowEpoch(), id]);
}

export async function revokeToken(db: Db, id: string): Promise<boolean> {
  const meta = await db.execute(
    "UPDATE mcp_tokens SET revoked = 1, revoked_at = ? WHERE id = ? AND revoked = 0",
    [nowEpoch(), id],
  );
  return meta.changes > 0;
}

export async function revokeTokensByClientId(
  db: Db,
  clientId: string,
  userEmail: string,
): Promise<number> {
  const meta = await db.execute(
    "UPDATE mcp_tokens SET revoked = 1, revoked_at = ? WHERE client_id = ? AND user_email = ? AND revoked = 0",
    [nowEpoch(), clientId, userEmail],
  );
  return meta.changes;
}

export async function listMcpTokens(db: Db): Promise<McpToken[]> {
  const { results } = await db.query<McpToken>("SELECT * FROM mcp_tokens ORDER BY created_at DESC");
  return results;
}

export async function updateTokenScope(db: Db, id: string, scope: McpTokenScope): Promise<boolean> {
  const meta = await db.execute("UPDATE mcp_tokens SET scope = ? WHERE id = ? AND revoked = 0", [
    scope,
    id,
  ]);
  return meta.changes > 0;
}

export async function deleteMcpToken(db: Db, id: string): Promise<boolean> {
  const meta = await db.execute("DELETE FROM mcp_tokens WHERE id = ? AND revoked = 1", [id]);
  return meta.changes > 0;
}

export async function deleteRevokedTokens(db: Db): Promise<number> {
  const meta = await db.execute("DELETE FROM mcp_tokens WHERE revoked = 1");
  return meta.changes;
}

export async function countRevokedTokens(db: Db): Promise<number> {
  const row = await db.firstOrNull<{ count: number }>(
    "SELECT COUNT(*) as count FROM mcp_tokens WHERE revoked = 1",
  );
  return row?.count ?? 0;
}
