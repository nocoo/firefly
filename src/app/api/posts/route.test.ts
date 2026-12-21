import { describe, it, expect, vi, beforeEach } from "bun:test";

vi.mock("@/lib/db", () => ({ getDb: vi.fn(() => ({})) }));
vi.mock("@/services/post-service", () => ({ PostService: { create: vi.fn() } }));

import { PostService } from "@/services/post-service";
import { POST } from "./route";

const VALID_EPISODE =
  "https://his.fm/episodes/manager-notes/same-mindset-makes-expansion-pointless";
const fakeReq = (extra: Record<string, unknown> = {}) =>
  ({
    json: vi
      .fn()
      .mockResolvedValue({ title: "Test", slug: "test-slug", content: "body", ...extra }),
  }) as never;

describe("POST /api/posts — optional string fields", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(PostService.create).mockResolvedValue({ id: "new" } as never);
  });

  it.each(["humanId", "human_id", "podcast_url", "podcastUrl"])(
    "returns 400 for wrong-type %s without calling PostService.create",
    async (field) => {
      for (const bad of [false, 0, true, 1, [], {}]) {
        const res = await POST(fakeReq({ [field]: bad }));
        expect(res.status).toBe(400);
      }
      expect(PostService.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    {},
    { humanId: null, podcastUrl: null },
    { human_id: "human-1", podcast_url: VALID_EPISODE },
  ])("creates post when optional fields are %j", async (extra) => {
    const res = await POST(fakeReq(extra));
    expect(res.status).toBe(201);
    expect(PostService.create).toHaveBeenCalledOnce();
  });
});
