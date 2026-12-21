import { api } from "./client";

const VALID = {
  webhookUrl: "https://example.com/api/webhook/test-project",
  apiKey: "test-api-key-1234567890abcdef",
};

describe("Backup config CRUD & unconfigured guards", () => {
  afterAll(async () => {
    await api.del("/api/backup");
  });

  it("returns configured: false when cleared and 422 on test/push/history", async () => {
    await api.del("/api/backup");
    const get = await api.get("/api/backup");
    expect(get.res.status).toBe(200);
    expect(get.data.configured).toBe(false);

    expect((await api.post("/api/backup/test")).res.status).toBe(422);
    expect((await api.post("/api/backup/push")).res.status).toBe(422);
    expect((await api.get("/api/backup/history")).res.status).toBe(422);
  });

  it.each([
    { apiKey: "key" },
    { webhookUrl: "not-a-url", apiKey: "key" },
    { webhookUrl: "https://example.com/webhook" },
  ])("PUT /api/backup rejects invalid initial payload %o", async (body) => {
    await api.del("/api/backup");
    expect((await api.put("/api/backup", body)).res.status).toBe(400);
  });

  it("PUT /api/backup rejects invalid JSON body", async () => {
    const { res } = await api.put("/api/backup", "not json", {
      headers: { "Content-Type": "application/json" },
    });
    expect(res.status).toBe(400);
  });

  it("saves config, masks apiKey, allows URL-only updates, and clears on DELETE", async () => {
    const save = await api.put("/api/backup", VALID);
    expect(save.res.status).toBe(200);
    expect(save.data.saved).toBe(true);

    const cfg = await api.get("/api/backup");
    expect(cfg.res.status).toBe(200);
    expect(cfg.data).toMatchObject({ configured: true, webhookUrl: VALID.webhookUrl });
    expect(cfg.data.apiKey).not.toBe(VALID.apiKey);
    expect(cfg.data.apiKey).toContain("\u2022");

    const updatedUrl = "https://example.com/api/webhook/updated-project";
    const upd = await api.put("/api/backup", { webhookUrl: updatedUrl });
    expect(upd.res.status).toBe(200);
    expect(upd.data.saved).toBe(true);

    const afterUpd = await api.get("/api/backup");
    expect(afterUpd.data.webhookUrl).toBe(updatedUrl);
    expect(afterUpd.data.apiKey).toContain("\u2022");

    const del = await api.del("/api/backup");
    expect(del.res.status).toBe(200);
    expect(del.data.cleared).toBe(true);
    expect((await api.get("/api/backup")).data.configured).toBe(false);
  });
});
