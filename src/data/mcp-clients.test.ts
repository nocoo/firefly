import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { McpClient } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import { createMcpClient, getMcpClientByClientId } from "./mcp-clients";

const sample: McpClient = {
  id: "client-1",
  client_id: "firefly_mcp_1",
  client_name: "Claude Code",
  client_secret: null,
  redirect_uris: '["http://localhost/cb"]',
  grant_types: '["authorization_code"]',
  created_at: 100,
};

describe("mcp-clients", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("creates client with default/custom grant_types and throws if reload fails", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull)
      .mockResolvedValueOnce(sample)
      .mockResolvedValueOnce(sample)
      .mockResolvedValueOnce(null);

    expect(
      await createMcpClient(db, {
        client_name: "Claude Code",
        redirect_uris: ["http://localhost/cb"],
      }),
    ).toEqual(sample);
    const params1 = vi.mocked(db.execute).mock.calls[0][1];
    expect(params1?.[1]).toMatch(/^firefly_mcp_/);
    expect(params1?.[4]).toBe('["authorization_code"]');

    await createMcpClient(db, {
      client_name: "Custom",
      redirect_uris: ["http://localhost/cb"],
      grant_types: ["authorization_code", "refresh_token"],
    });
    expect(vi.mocked(db.execute).mock.calls[1][1]?.[4]).toBe(
      '["authorization_code","refresh_token"]',
    );

    await expect(
      createMcpClient(db, { client_name: "X", redirect_uris: ["http://localhost/cb"] }),
    ).rejects.toThrow(/Failed to retrieve mcp_client/);
  });

  it("looks up client by client_id", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sample).mockResolvedValueOnce(null);
    expect(await getMcpClientByClientId(db, "firefly_mcp_1")).toEqual(sample);
    expect(await getMcpClientByClientId(db, "missing")).toBeNull();
  });
});
