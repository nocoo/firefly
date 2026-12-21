import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { createMockPostWithAgent } from "@/data/core/test-utils";
import { getPostAuthor, getPostAuthorForMeta } from "./author";

const CDN = "https://test-cdn.example.com/uploads/firefly";

describe("getPostAuthor & getPostAuthorForMeta", () => {
  beforeEach(() => {
    vi.stubEnv("R2_PUBLIC_URL", "https://test-cdn.example.com");
    vi.stubEnv("R2_KEY_PREFIX", "uploads/firefly/");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    [
      { human_id: "h1", human_name: "Li", human_slug: "li", human_avatar_version: "v9" },
      {
        type: "human",
        id: "h1",
        name: "Li",
        slug: "li",
        avatarUrl: `${CDN}/humans/h1/v9/avatar-80.jpg`,
      },
    ],
    [
      { ai_agent_id: "a1", agent_name: null, human_id: "h1", human_name: "Li", human_slug: "li" },
      { type: "human", id: "h1", name: "Li", slug: "li", avatarUrl: null },
    ],
    [
      { ai_agent_id: "a1", agent_name: "Claude", agent_slug: "claude", agent_avatar_version: "v1" },
      {
        type: "agent",
        id: "a1",
        name: "Claude",
        slug: "claude",
        avatarUrl: `${CDN}/agents/a1/v1/avatar-128.jpg`,
      },
    ],
    [
      { ai_agent_id: "a1", agent_name: "Claude", agent_slug: null, agent_avatar_version: null },
      { type: "agent", id: "a1", name: "Claude", slug: "", avatarUrl: null },
    ],
    [
      { ai_agent_id: null, human_id: null, human_name: null, human_slug: null },
      { type: "human", id: "", name: "", slug: "", avatarUrl: null },
    ],
  ])("resolves case %#", (overrides, expected) => {
    const post = createMockPostWithAgent(overrides);
    expect(getPostAuthor(post)).toEqual(expected as never);
    expect(getPostAuthorForMeta(post, "https://e.com")).toEqual({
      name: expected.name,
      url: "https://e.com",
    });
  });
});
