import { describe, it, expect, vi, beforeEach } from "bun:test";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: vi.fn(() => ({})) }));
vi.mock("@/data/entities/post", () => ({ getPostBySlug: vi.fn() }));
vi.mock("@/data/public-content", () => ({ getPostBySlug: vi.fn() }));
vi.mock("@/services/post-service", () => ({ PostService: { update: vi.fn(), delete: vi.fn() } }));

import { auth } from "@/lib/auth";
import { getPostBySlug } from "@/data/entities/post";
import { getPostBySlug as getPublicPostBySlug } from "@/data/public-content";
import { PostService } from "@/services/post-service";
import { GET, PUT, DELETE } from "./route";

const ctx = { params: Promise.resolve({ slug: "hello-world" }) };
const adminSession = { user: { email: "admin@example.com" } } as never;
const fakeReq = (body: unknown = {}) => ({ json: vi.fn().mockResolvedValue(body) }) as never;

beforeEach(() => vi.clearAllMocks());

describe("PUT & DELETE /api/posts/[slug] — in-route auth & validation", () => {
  it.each([
    ["PUT", PUT, null],
    ["PUT", PUT, {}],
    ["DELETE", DELETE, null],
  ])("%s returns 401 when session is %j", async (_name, handler, session) => {
    vi.mocked(auth).mockResolvedValue(session as never);
    const res = await handler(fakeReq({ title: "hacked" }), ctx);
    expect(res.status).toBe(401);
    expect(getPostBySlug).not.toHaveBeenCalled();
    expect(PostService.update).not.toHaveBeenCalled();
    expect(PostService.delete).not.toHaveBeenCalled();
  });

  it.each([
    ["PUT", PUT],
    ["DELETE", DELETE],
  ])("%s reaches data layer when authenticated", async (_name, handler) => {
    vi.mocked(auth).mockResolvedValue(adminSession);
    vi.mocked(getPostBySlug).mockResolvedValue(null);
    const res = await handler(fakeReq({ title: "ok" }), ctx);
    expect(getPostBySlug).toHaveBeenCalled();
    expect(res.status).toBe(404);
  });

  it.each([{ humanId: { bad: true } }, { podcast_url: 42, title: "changed" }])(
    "PUT returns 400 for wrong-type body %j",
    async (body) => {
      vi.mocked(auth).mockResolvedValue(adminSession);
      vi.mocked(getPostBySlug).mockResolvedValue({ id: "post-1", slug: "hello-world" } as never);
      const res = await PUT(fakeReq(body), ctx);
      expect(res.status).toBe(400);
      expect(PostService.update).not.toHaveBeenCalled();
    },
  );

  it("PUT passes podcastUrl null to clear the field", async () => {
    vi.mocked(auth).mockResolvedValue(adminSession);
    vi.mocked(getPostBySlug).mockResolvedValue({ id: "post-1", slug: "hello-world" } as never);
    vi.mocked(PostService.update).mockResolvedValue({ id: "post-1", podcastUrl: null } as never);

    const res = await PUT(fakeReq({ podcastUrl: null }), ctx);
    expect(res.status).toBe(200);
    expect(PostService.update).toHaveBeenCalledWith(
      {},
      "post-1",
      expect.objectContaining({ podcastUrl: null }),
    );
  });
});

describe("GET /api/posts/[slug]", () => {
  it("remains public without calling auth()", async () => {
    vi.mocked(getPublicPostBySlug).mockResolvedValue(null);
    const res = await GET({} as never, ctx);
    expect(auth).not.toHaveBeenCalled();
    expect(getPublicPostBySlug).toHaveBeenCalled();
    expect(res.status).toBe(404);
  });
});
