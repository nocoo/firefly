import { api } from "./client";

describe("GET /api/system/memory", () => {
  it("returns memory stats with numeric summary", async () => {
    const { res, data } = await api.get("/api/system/memory");
    expect(res.status).toBe(200);
    expect(data.memory).toMatchObject({
      current: expect.anything(),
      history: expect.anything(),
      summary: {
        peakHeapMB: expect.any(Number),
        avgHeapMB: expect.any(Number),
        sampleCount: expect.anything(),
        collectionStarted: expect.anything(),
        uptimeSeconds: expect.any(Number),
      },
    });
  });
});
