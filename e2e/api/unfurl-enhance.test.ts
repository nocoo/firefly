import { api } from "./client";

describe("POST /api/unfurl/enhance", () => {
  it.each([{}, { bodyText: "Some body text" }])("returns 400 for %o", async (body) => {
    expect((await api.post("/api/unfurl/enhance", body)).res.status).toBe(400);
  });

  it("returns 502 when AI is not configured", async () => {
    await api.put("/api/settings/ai", { provider: "", apiKey: "" });
    const { res } = await api.post("/api/unfurl/enhance", {
      title: "Test Title",
      description: "Test description for enhancement",
    });
    expect(res.status).toBe(502);
  });
});

describe("GET /api/favicon", () => {
  it.each(["/api/favicon", "/api/favicon?size=48", "/api/favicon?size=999"])(
    "redirects (302) for %s",
    async (path) => {
      const { res } = await api.get(path, { redirect: "manual" });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBeTruthy();
    },
  );
});
