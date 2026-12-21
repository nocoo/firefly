import { api } from "./client";

describe("POST/DELETE /api/upload/logo", () => {
  it("returns 400 when no file provided", async () => {
    const { res, data } = await api.post("/api/upload/logo", new FormData());
    expect(res.status).toBe(400);
    expect(data.error).toContain("No file");
  });

  it("returns 400 for non-image file", async () => {
    const form = new FormData();
    form.append("file", new File(["not an image"], "test.txt", { type: "text/plain" }));
    const { res, data } = await api.post("/api/upload/logo", form);
    expect(res.status).toBe(400);
    expect(data.error).toBeTruthy();
  });

  it.todo("uploads a square PNG and returns 201");
  it.todo("removes logo and returns 200");

  it("returns 404 when no logo exists", async () => {
    await api.del("/api/upload/logo").catch(() => {});
    const { res, data } = await api.del("/api/upload/logo");
    expect(res.status).toBe(404);
    expect(data.error).toContain("No logo");
  });
});
