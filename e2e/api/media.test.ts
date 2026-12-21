import { api, minimalPng, uid, withPost } from "./client";

async function uploadPng(filename = `${uid("e2e-media")}.png`) {
  const form = new FormData();
  form.append("file", new File([minimalPng()], filename, { type: "image/png" }));
  const { res, data } = await api.post("/api/media", form);
  return { res, data };
}

describe("Media API", () => {
  it("GET /api/media returns paginated list and filters by post_id", async () => {
    const { res, data } = await api.get("/api/media");
    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      total: expect.any(Number),
      page: expect.any(Number),
      pageSize: expect.any(Number),
    });
    expect(Array.isArray(data.media)).toBe(true);

    const filtered = await api.get("/api/media?post_id=nonexistent-post-xyz");
    expect(filtered.res.status).toBe(200);
    expect(filtered.data.media).toEqual([]);
  });

  it("POST, GET, and DELETE /api/media lifecycle", async () => {
    const up = await uploadPng("e2e-upload-test.png");
    expect(up.res.status).toBe(201);
    expect(up.data).toMatchObject({
      id: expect.any(String),
      url: expect.any(String),
      r2_key: expect.any(String),
      filename: expect.any(String),
      mime_type: "image/png",
    });

    const single = await api.get(`/api/media/${up.data.id}`);
    expect(single.res.status).toBe(200);
    expect(single.data).toMatchObject({ id: up.data.id, mime_type: "image/png" });
    expect(single.data).toHaveProperty("filename");
    expect(single.data).toHaveProperty("r2_key");

    expect((await api.del(`/api/media/${up.data.id}`)).res.status).toBe(204);
    expect((await api.get(`/api/media/${up.data.id}`)).res.status).toBe(404);
    expect((await api.del("/api/media/nonexistent-id-xyz")).res.status).toBe(404);
  });

  it("PATCH /api/media/associate backfills orphans, keeps existing, and rejects invalid postId", async () => {
    const { data: media } = await uploadPng("e2e-associate-orphan.png");
    try {
      await withPost({ title: "E2E Associate Test" }, async (post) => {
        const assoc = await api.patch("/api/media/associate", {
          mediaIds: [media.id],
          postId: post.id,
        });
        expect(assoc.res.status).toBe(200);
        expect(assoc.data.updated).toBeGreaterThanOrEqual(1);

        const list = await api.get(`/api/media?post_id=${post.id}`);
        expect(list.data.media.some((m: { id: string }) => m.id === media.id)).toBe(true);

        const repeat = await api.patch("/api/media/associate", {
          mediaIds: [media.id],
          postId: post.id,
        });
        expect(repeat.res.status).toBe(200);
        expect(typeof repeat.data.updated).toBe("number");

        const bad = await api.patch("/api/media/associate", {
          mediaIds: [media.id],
          postId: "nonexistent-post-xyz",
        });
        expect(bad.res.status).toBe(400);
        expect(bad.data).toHaveProperty("error");
      });
    } finally {
      await api.del(`/api/media/${media.id}`).catch(() => {});
    }
  });

  it("GET /api/media/years returns list of years with counts", async () => {
    const { res, data } = await api.get("/api/media/years");
    expect(res.status).toBe(200);
    expect(Array.isArray(data.years)).toBe(true);
    if (data.years.length > 0) {
      expect(typeof data.years[0].year).toBe("number");
      expect(typeof data.years[0].count).toBe("number");
    }
  });
});
