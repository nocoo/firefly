import { api } from "./client";

describe("GET /api/live", () => {
  it("returns 200 with system1-live fields and required headers", async () => {
    const { res, data } = await api.get("/api/live");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(data).toMatchObject({
      status: "ok",
      version: expect.any(String),
      checks: { db: "ok" },
      component: "firefly",
      timestamp: expect.any(String),
      uptime: expect.any(Number),
      database: { connected: true },
    });
  });
});
