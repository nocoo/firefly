import { api } from "./client";

describe("Backup pull-key CRUD & pull webhook auth", () => {
  afterAll(async () => {
    await api.del("/api/backup/pull-key");
  });

  it("handles pull-key GET/POST/DELETE lifecycle", async () => {
    await api.del("/api/backup/pull-key");
    const empty = await api.get("/api/backup/pull-key");
    expect(empty.res.status).toBe(200);
    expect(empty.data.configured).toBe(false);

    const gen = await api.post("/api/backup/pull-key");
    expect(gen.res.status).toBe(200);
    expect(typeof gen.data.key).toBe("string");
    expect(gen.data.key.length).toBeGreaterThan(0);

    const got = await api.get("/api/backup/pull-key");
    expect(got.data.configured).toBe(true);
    expect(got.data.key).toBeDefined();

    const rev = await api.del("/api/backup/pull-key");
    expect(rev.res.status).toBe(200);
    expect(rev.data.revoked).toBe(true);
    expect((await api.get("/api/backup/pull-key")).data.configured).toBe(false);
  });

  it("enforces X-Webhook-Key auth on HEAD/POST /api/backup/pull and 422 without push config", async () => {
    const { data } = await api.post("/api/backup/pull-key");
    const pullKey = data.key as string;
    await api.del("/api/backup");

    expect((await api.head("/api/backup/pull")).res.status).toBe(401);
    expect(
      (await api.head("/api/backup/pull", { headers: { "X-Webhook-Key": "invalid-key" } })).res
        .status,
    ).toBe(401);
    expect(
      (await api.head("/api/backup/pull", { headers: { "X-Webhook-Key": pullKey } })).res.status,
    ).toBe(200);
    expect((await api.post("/api/backup/pull")).res.status).toBe(401);
    expect(
      (await api.post("/api/backup/pull", undefined, { headers: { "X-Webhook-Key": pullKey } })).res
        .status,
    ).toBe(422);
  });
});
