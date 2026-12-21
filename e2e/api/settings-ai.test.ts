import { api } from "./client";

describe("Settings AI API", () => {
  it("GET /api/settings/ai returns AI settings with masked key", async () => {
    const { res, data } = await api.get("/api/settings/ai");
    expect(res.status).toBe(200);
    expect(data).toHaveProperty("provider");
    expect(data).toHaveProperty("hasApiKey");
    if (data.apiKey) expect(data.apiKey).toMatch(/^\*+|^$/);
  });

  it("PUT /api/settings/ai updates model, provider, sdkType, and clears provider", async () => {
    const m = await api.put("/api/settings/ai", { model: "gpt-4o-mini" });
    expect(m.res.status).toBe(200);
    expect(m.data.model).toBe("gpt-4o-mini");

    const valid = await api.put("/api/settings/ai", {
      provider: "anthropic",
      sdkType: "anthropic",
    });
    expect(valid.res.status).toBe(200);
    expect(valid.data).toMatchObject({ provider: "anthropic", sdkType: "anthropic" });

    const cleared = await api.put("/api/settings/ai", { provider: "" });
    expect(cleared.res.status).toBe(200);
    expect(cleared.data.provider).toBe("");
  });

  it.each([{ provider: "invalid-provider-xyz" }, { sdkType: "invalid-sdk" }])(
    "PUT /api/settings/ai returns 400 for %o",
    async (body) => {
      expect((await api.put("/api/settings/ai", body)).res.status).toBe(400);
    },
  );

  it("POST /api/settings/ai/test returns 400 when AI is not configured", async () => {
    await api.put("/api/settings/ai", { provider: "", apiKey: "" });
    const { res, data } = await api.post("/api/settings/ai/test");
    expect(res.status).toBe(400);
    expect(data.error).toContain("configured");
  });
});
