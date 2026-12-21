import { describe, it, expect, vi, beforeEach } from "bun:test";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: vi.fn(() => ({})) }));
vi.mock("@/lib/r2-client", () => ({ getR2ClientAdapter: vi.fn(() => ({})) }));
vi.mock("@/data/entities/media", () => ({ getMediaById: vi.fn() }));
vi.mock("@/services/media-service", () => ({ MediaService: { delete: vi.fn() } }));

import { auth } from "@/lib/auth";
import { getMediaById } from "@/data/entities/media";
import { MediaService } from "@/services/media-service";
import { GET, DELETE } from "./route";

const ctx = { params: Promise.resolve({ id: "media-1" }) };
const fakeReq = {} as never;

describe("/api/media/[id] — in-route auth", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["GET", GET, null],
    ["GET", GET, {}],
    ["DELETE", DELETE, null],
  ])("%s returns 401 when session is %j", async (_name, handler, session) => {
    vi.mocked(auth).mockResolvedValue(session as never);
    const res = await handler(fakeReq, ctx);
    expect(res.status).toBe(401);
    expect(getMediaById).not.toHaveBeenCalled();
    expect(MediaService.delete).not.toHaveBeenCalled();
  });

  it.each([
    ["GET", GET],
    ["DELETE", DELETE],
  ])("%s reaches data layer when authenticated", async (_name, handler) => {
    vi.mocked(auth).mockResolvedValue({ user: { email: "admin@example.com" } } as never);
    vi.mocked(getMediaById).mockResolvedValue(null);
    const res = await handler(fakeReq, ctx);
    expect(getMediaById).toHaveBeenCalled();
    expect(res.status).toBe(404);
  });
});
