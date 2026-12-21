import { api } from "./client";

describe("Settings API", () => {
  it("GET /api/settings returns site settings", async () => {
    const { res, data } = await api.get("/api/settings");
    expect(res.status).toBe(200);
    expect(data).toHaveProperty("postsPerPage");
  });

  it("PUT /api/settings round-trips WeChat settings and postsPerPage", async () => {
    const { data: original } = await api.get("/api/settings");
    try {
      const set = await api.put("/api/settings", {
        wechat_name: "Configured account",
        wechat_qr_image_url: "/journal-wechat-qr.svg",
        wechat_avatar_url: "https://example.com/avatar.png",
      });
      expect(set.res.status).toBe(200);
      expect(set.data).toMatchObject({
        wechatName: "Configured account",
        wechatQrImageUrl: "/journal-wechat-qr.svg",
        wechatAvatarUrl: "https://example.com/avatar.png",
        siteName: original.siteName,
      });

      const partial = await api.put("/api/settings", { wechat_avatar_url: "" });
      expect(partial.res.status).toBe(200);
      expect(partial.data.wechatName).toBe("Configured account");

      const nextPerPage = original.postsPerPage === 10 ? 15 : 10;
      const perPage = await api.put("/api/settings", { postsPerPage: nextPerPage });
      expect(perPage.res.status).toBe(200);
      expect(perPage.data.postsPerPage).toBe(nextPerPage);
    } finally {
      const restore = await api.put("/api/settings", {
        wechat_name: original.wechatName,
        wechat_qr_image_url: original.wechatQrImageUrl,
        wechat_avatar_url: original.wechatAvatarUrl,
        postsPerPage: original.postsPerPage,
      });
      expect(restore.res.status).toBe(200);
    }
  });

  it.each([
    { wechat_qr_image_url: "javascript:alert(1)" },
    { wechat_avatar_url: "//example.com/avatar.png" },
    { wechat_qr_image_url: "data:image/png;base64,test" },
    { wechat_name: "x".repeat(256) },
    { wechat_name: null },
    { postsPerPage: "not-a-number" },
  ])("PUT /api/settings rejects invalid payload %o", async (body) => {
    expect((await api.put("/api/settings", body)).res.status).toBe(400);
  });
});
