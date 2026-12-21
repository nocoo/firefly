import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import type { Human } from "@/models/types";
import { findPublicProfile, hashNormalizedEmail, parseProfileQuery } from "./human-profile";

const human = (overrides: Partial<Human> = {}): Human => ({
  id: "h1",
  name: "Li Zheng",
  slug: "li-zheng",
  description: null,
  email: "li@example.com",
  profile_public: 1,
  avatar_version: "v1",
  created_at: 1,
  updated_at: 1,
  ...overrides,
});

describe("human-profile", () => {
  beforeEach(() => {
    vi.stubEnv("R2_PUBLIC_URL", "https://cdn.test");
    vi.stubEnv("R2_KEY_PREFIX", "uploads/firefly/");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["li@example.com", "a".repeat(64), { kind: "hash", value: "a".repeat(64) }],
    ["li@example.com", "not-a-hash", { kind: "none", value: null }],
    ["li@example.com", "", { kind: "none", value: null }],
    ["  LI@Example.COM ", null, { kind: "email", value: "li@example.com" }],
    [null, null, { kind: "none", value: null }],
  ])("parseProfileQuery(%j, %j)", (email, hash, expected) => {
    expect(parseProfileQuery(email, hash)).toEqual(expected as never);
  });

  it("finds public human by email/hash and hides non-public or missing records", () => {
    const h = human();
    expect(findPublicProfile([h], { kind: "email", value: "li@example.com" })).toEqual({
      name: "Li Zheng",
      avatar: "https://cdn.test/uploads/firefly/humans/h1/v1/avatar-80.jpg",
    });
    expect(
      findPublicProfile([h], { kind: "hash", value: hashNormalizedEmail("li@example.com") }).name,
    ).toBe("Li Zheng");
    expect(findPublicProfile([h], { kind: "none", value: null })).toEqual({
      name: null,
      avatar: null,
    });
    expect(
      findPublicProfile([human({ profile_public: 0 })], { kind: "email", value: "li@example.com" }),
    ).toEqual({ name: null, avatar: null });
    expect(
      findPublicProfile([human({ email: null })], { kind: "email", value: "a@e.com" }),
    ).toEqual({ name: null, avatar: null });
  });
});
