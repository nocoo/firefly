import type { Db } from "@/lib/db";
import type { McpAuthCode } from "@/models/types";
import { nowEpoch } from "@/data/core/sql";

export interface CreateMcpAuthCodeInput {
  state: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method?: string;
  scope?: string;
  expires_at: number;
}

export const AUTH_CODE_TTL = 10 * 60;

export async function createAuthSession(db: Db, input: CreateMcpAuthCodeInput): Promise<void> {
  await db.execute(
    `INSERT INTO mcp_auth_codes
      (state, client_id, redirect_uri, code_challenge, code_challenge_method, scope, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.state,
      input.client_id,
      input.redirect_uri,
      input.code_challenge,
      input.code_challenge_method ?? "S256",
      input.scope ?? "mcp:full",
      input.expires_at,
    ],
  );
}

export async function upgradeAuthSession(
  db: Db,
  state: string,
  code: string,
  userEmail: string,
): Promise<boolean> {
  const now = nowEpoch();
  const meta = await db.execute(
    `UPDATE mcp_auth_codes SET code = ?, user_email = ?, expires_at = ?
     WHERE state = ? AND code IS NULL AND expires_at > ?`,
    [code, userEmail, now + AUTH_CODE_TTL, state, now],
  );
  return meta.changes > 0;
}

export function getAuthCodeByCode(db: Db, code: string): Promise<McpAuthCode | null> {
  return db.firstOrNull<McpAuthCode>(
    "SELECT * FROM mcp_auth_codes WHERE code = ? AND consumed = 0 AND expires_at > ?",
    [code, nowEpoch()],
  );
}

export function getAuthSessionByState(db: Db, state: string): Promise<McpAuthCode | null> {
  return db.firstOrNull<McpAuthCode>(
    "SELECT * FROM mcp_auth_codes WHERE state = ? AND expires_at > ?",
    [state, nowEpoch()],
  );
}

export async function consumeAuthCode(db: Db, code: string): Promise<boolean> {
  const meta = await db.execute(
    "UPDATE mcp_auth_codes SET consumed = 1 WHERE code = ? AND consumed = 0",
    [code],
  );
  return meta.changes > 0;
}
