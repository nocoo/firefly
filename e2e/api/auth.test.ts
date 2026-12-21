import { api, uid, withPost } from "./client";

describe("Auth bypass & read-only endpoints", () => {
  it.each(["/admin", "/admin/posts"])("GET %s is accessible with E2E_SKIP_AUTH=true", async (p) => {
    const { res } = await api.get(p, { redirect: "manual" });
    expect([200, 307, 308]).toContain(res.status);
  });

  it("allows POST/DELETE /api/posts and PUT /api/settings under auth bypass", async () => {
    await withPost({ title: "Auth Bypass Test" }, async () => {});

    const slug = uid("auth-delete-test");
    expect(
      (
        await api.post("/api/posts", {
          title: "Auth Delete",
          slug,
          content: "bye",
          status: "draft",
        })
      ).res.status,
    ).toBe(201);
    expect((await api.del(`/api/posts/${slug}`)).res.status).toBe(200);

    const { res: getRes, data: settings } = await api.get("/api/settings");
    expect(getRes.status).toBe(200);
    expect(
      (await api.put("/api/settings", { postsPerPage: settings.postsPerPage })).res.status,
    ).toBe(200);
  });

  it.each(["/api/posts", "/api/settings"])("GET %s is accessible without auth", async (p) => {
    expect((await api.get(p)).res.status).toBe(200);
  });
});
