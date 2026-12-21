import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { McpAuthCode } from "@/models/types";
import { createMockDb } from "@/data/core/test-utils";
import {
  AUTH_CODE_TTL,
  consumeAuthCode,
  createAuthSession,
  getAuthCodeByCode,
  getAuthSessionByState,
  upgradeAuthSession,
} from "./mcp-auth-codes";

const sample: McpAuthCode = {
  state: "s1",
  code: "c1",
  client_id: "cid",
  redirect_uri: "http://localhost/cb",
  code_challenge: "ch",
  code_challenge_method: "S256",
  user_email: "a@b.com",
  scope: "mcp:full",
  expires_at: 9999999999,
  consumed: 0,
  created_at: 100,
};

describe("mcp-auth-codes", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("createAuthSession applies defaults and respects custom method/scope", async () => {
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
    await createAuthSession(db, {
      state: "s1",
      client_id: "cid",
      redirect_uri: "http://localhost/cb",
      code_challenge: "ch",
      expires_at: 1000 + AUTH_CODE_TTL,
    });
    expect(vi.mocked(db.execute).mock.calls[0][1]?.slice(4, 6)).toEqual(["S256", "mcp:full"]);

    await createAuthSession(db, {
      state: "s2",
      client_id: "cid",
      redirect_uri: "http://localhost/cb",
      code_challenge: "ch",
      code_challenge_method: "plain",
      scope: "mcp:read",
      expires_at: 2000,
    });
    expect(vi.mocked(db.execute).mock.calls[1][1]?.slice(4, 6)).toEqual(["plain", "mcp:read"]);
  });

  it.each([
    [1, true],
    [0, false],
  ])("upgradeAuthSession & consumeAuthCode with changes=%i -> %s", async (changes, expected) => {
    vi.mocked(db.execute).mockResolvedValue({ changes, duration: 1 });
    expect(await upgradeAuthSession(db, "s1", "c1", "u@t.com")).toBe(expected);
    expect(await consumeAuthCode(db, "c1")).toBe(expected);
  });

  it.each([
    ["getAuthCodeByCode", getAuthCodeByCode, "code = ?", "c1"],
    ["getAuthSessionByState", getAuthSessionByState, "state = ?", "s1"],
  ] as const)("%s queries %s and handles null", async (_name, fn, clause, arg) => {
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sample).mockResolvedValueOnce(null);
    expect(await fn(db, arg)).toEqual(sample);
    expect(vi.mocked(db.firstOrNull).mock.calls[0][0]).toContain(clause);
    expect(await fn(db, "missing")).toBeNull();
  });
});
