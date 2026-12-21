import type { Db } from "@/lib/db";
import type { McpClient } from "@/models/types";
import { nowEpoch } from "@/data/core/sql";

export interface CreateMcpClientInput {
  client_name: string;
  redirect_uris: string[];
  grant_types?: string[];
}

export async function createMcpClient(db: Db, input: CreateMcpClientInput): Promise<McpClient> {
  const id = crypto.randomUUID();
  const clientId = `firefly_mcp_${crypto.randomUUID()}`;
  await db.execute(
    `INSERT INTO mcp_clients (id, client_id, client_name, redirect_uris, grant_types, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      clientId,
      input.client_name,
      JSON.stringify(input.redirect_uris),
      JSON.stringify(input.grant_types ?? ["authorization_code"]),
      nowEpoch(),
    ],
  );
  const client = await db.firstOrNull<McpClient>("SELECT * FROM mcp_clients WHERE id = ?", [id]);
  if (!client) throw new Error(`Failed to retrieve mcp_client ${id} after creation`);
  return client;
}

export function getMcpClientByClientId(db: Db, clientId: string): Promise<McpClient | null> {
  return db.firstOrNull<McpClient>("SELECT * FROM mcp_clients WHERE client_id = ?", [clientId]);
}
