import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { McpToken } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import {
  countRevokedTokens,
  createMcpToken,
  deleteMcpToken,
  deleteRevokedTokens,
  generateAccessToken,
  generateRefreshToken,
  getValidTokenByHash,
  getValidTokenByRefreshHash,
  listMcpTokens,
  revokeToken,
  revokeTokensByClientId,
  sha256,
  updateLastUsed,
  updateTokenScope,
} from "./mcp-tokens";

const sample: McpToken = {
  id: "tok-1",
  access_token_hash: "ah",
  access_token_preview: "test_at_0000...0000",
  refresh_token_hash: "rh",
  client_id: "c1",
  user_email: "a@b.com",
  scope: "full",
  client_name: "Claude",
  last_used_at: null,
  revoked: 0,
  revoked_at: null,
  created_at: 100,
};

describe("mcp-tokens", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("hashes consistently with sha256 and generates prefixed unique tokens", async () => {
    const h1 = await sha256("hello");
    expect(h1).toBe(await sha256("hello"));
    expect(h1).toHaveLength(64);
    expect(h1).not.toBe(await sha256("world"));

    const at = generateAccessToken();
    const rt = generateRefreshToken();
    expect(at).toMatch(/^firefly_at_[0-9a-f]{48}$/);
    expect(rt).toMatch(/^firefly_rt_[0-9a-f]{48}$/);
    expect(at).not.toBe(generateAccessToken());
  });

  it("creates token with default scope/null client_name and throws if reload fails", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sample).mockResolvedValueOnce(null);

    expect(
      await createMcpToken(db, {
        access_token_hash: "ah",
        access_token_preview: "p",
        refresh_token_hash: "rh",
        client_id: "c1",
        user_email: "a@b.com",
      }),
    ).toEqual(sample);
    expect(vi.mocked(db.execute).mock.calls[0][1]?.slice(6, 8)).toEqual(["full", null]);

    await expect(
      createMcpToken(db, {
        access_token_hash: "ah",
        access_token_preview: "p",
        refresh_token_hash: "rh",
        client_id: "c1",
        user_email: "a@b.com",
        scope: "author",
        client_name: "Bot",
      }),
    ).rejects.toThrow(/Failed to retrieve mcp_token/);
  });

  it.each([
    ["getValidTokenByHash", getValidTokenByHash, "access_token_hash = ?"],
    ["getValidTokenByRefreshHash", getValidTokenByRefreshHash, "refresh_token_hash = ?"],
  ] as const)("%s queries %s and returns null on miss", async (_name, fn, clause) => {
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sample).mockResolvedValueOnce(null);
    expect(await fn(db, "h")).toEqual(sample);
    expect(vi.mocked(db.firstOrNull).mock.calls[0][0]).toContain(clause);
    expect(await fn(db, "bad")).toBeNull();
  });

  it("updates last_used_at, lists tokens, and counts/deletes/revokes tokens", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    await updateLastUsed(db, "tok-1");
    expect(vi.mocked(db.execute).mock.calls[0][0]).toContain("last_used_at = ?");

    vi.mocked(db.query).mockResolvedValue({ results: [sample], meta: { changes: 0, duration: 1 } });
    expect(await listMcpTokens(db)).toEqual([sample]);

    vi.mocked(db.firstOrNull).mockResolvedValueOnce({ count: 3 }).mockResolvedValueOnce(null);
    expect(await countRevokedTokens(db)).toBe(3);
    expect(await countRevokedTokens(db)).toBe(0);

    vi.mocked(db.execute).mockResolvedValue({ changes: 2, duration: 1 });
    expect(await revokeTokensByClientId(db, "c1", "a@b.com")).toBe(2);
    expect(await deleteRevokedTokens(db)).toBe(2);
  });

  it.each([
    [1, true],
    [0, false],
  ])("revokeToken, updateTokenScope, deleteMcpToken with changes=%i -> %s", async (changes, ok) => {
    vi.mocked(db.execute).mockResolvedValue({ changes, duration: 1 });
    expect(await revokeToken(db, "tok-1")).toBe(ok);
    expect(await updateTokenScope(db, "tok-1", "author")).toBe(ok);
    expect(await deleteMcpToken(db, "tok-1")).toBe(ok);
  });
});
