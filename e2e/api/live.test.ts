import { api } from "./client";

describe("GET /api/live", () => {
  it("returns 200 with surety-standard fields and Cache-Control: no-store", async () => {
    const { res, data } = await api.get("/api/live");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(data).toMatchObject({
      status: "ok",
      version: expect.any(String),
      component: "firefly",
      timestamp: expect.any(String),
      uptime: expect.any(Number),
      database: { connected: true },
    });
  });
});
