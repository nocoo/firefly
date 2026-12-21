import { api } from "./client";

describe.concurrent("GET /api/analytics", () => {
  it("returns 30-day summary with overview, deltas, aggregates, and daily entries", async () => {
    const { res, data } = await api.get("/api/analytics");
    expect(res.status).toBe(200);
    expect(data.period.days).toBe(30);
    expect(data.period).toHaveProperty("startDate");
    expect(data.period).toHaveProperty("endDate");
    for (const k of ["total", "human", "search", "ai", "otherBot"]) {
      expect(data.overview).toHaveProperty(k);
    }
    for (const k of ["totalDelta", "humanDelta", "searchDelta", "aiDelta", "otherBotDelta"]) {
      const v = data.overview[k];
      expect(v === null || typeof v === "number" || v === "new").toBe(true);
    }
    for (const k of ["countries", "platforms", "browsers"]) {
      expect(data.aggregates).toHaveProperty(k);
    }
    expect(Array.isArray(data.daily)).toBe(true);
    if (data.daily.length > 0) {
      for (const k of ["date", "human", "search", "ai", "otherBot"]) {
        expect(data.daily[0]).toHaveProperty(k);
      }
      expect(typeof data.daily[0].human).toBe("number");
    }
  });

  it("respects days param, clamps 0..9999 into 1..365, and aligns period endDate", async () => {
    const [r0, r7, r90, rMax] = await Promise.all([
      api.get("/api/analytics?days=0"),
      api.get("/api/analytics?days=7"),
      api.get("/api/analytics?days=90"),
      api.get("/api/analytics?days=9999"),
    ]);
    for (const r of [r0, r7, r90, rMax]) expect(r.res.status).toBe(200);
    expect(r0.data.period.days).toBeGreaterThanOrEqual(1);
    expect(r7.data.period.days).toBe(7);
    expect(rMax.data.period.days).toBeLessThanOrEqual(365);
    expect(r7.data.period.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r7.data.period.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r90.data.period.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r7.data.period.endDate).toBe(r90.data.period.endDate);
    expect(r90.data.period.startDate < r7.data.period.startDate).toBe(true);
  });
});

describe.concurrent("GET /api/analytics/source", () => {
  it.each([
    ["human", ["topPages", "topReferrers", "devices", "browsers", "os", "countries", "recent24h"]],
    ["search", ["bots", "topPages", "dailyByBot", "crawlerVsPage"]],
    ["ai", ["bots", "topPages", "dailyByBot"]],
    ["other", ["byCategory", "socialBots", "monitorBots", "unknownBots"]],
  ] as const)("returns %s source detail shape", async (type, fields) => {
    const { res, data } = await api.get(`/api/analytics/source?type=${type}&days=7`);
    expect(res.status).toBe(200);
    expect(data.type).toBe(type);
    for (const f of fields) expect(data).toHaveProperty(f);
    if (type === "human") expect(typeof data.recent24h).toBe("number");
    if (type === "search" || type === "ai") {
      expect(Array.isArray(data.bots)).toBe(true);
      expect(Array.isArray(data.dailyByBot)).toBe(true);
    }
    if (type === "other") expect(Array.isArray(data.byCategory)).toBe(true);
  });

  it.each(["", "?type=invalid"])("returns 400 with Invalid type for %s", async (qs) => {
    const { res, data } = await api.get(`/api/analytics/source${qs}`);
    expect(res.status).toBe(400);
    expect(data.error).toContain("Invalid type");
  });

  it("handles days=7, 30, 9999, invalid and validates topPages item shape", async () => {
    const [r7, r30, rMax, rBad] = await Promise.all([
      api.get("/api/analytics/source?type=human&days=7"),
      api.get("/api/analytics/source?type=human&days=30"),
      api.get("/api/analytics/source?type=human&days=9999"),
      api.get("/api/analytics/source?type=human&days=invalid"),
    ]);
    for (const r of [r7, r30, rMax, rBad]) expect(r.res.status).toBe(200);
    expect(r7.data.type).toBe("human");
    expect(r30.data.type).toBe("human");
    if (r30.data.topPages.length > 0) {
      expect(r30.data.topPages[0]).toMatchObject({
        path: expect.anything(),
        title: expect.anything(),
        isPost: expect.any(Boolean),
        views: expect.any(Number),
      });
    }
  });
});
