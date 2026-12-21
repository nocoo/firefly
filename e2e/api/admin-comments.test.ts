import { api, uid } from "./client";

describe("DELETE /api/admin/comments/[id]", () => {
  it("returns 404 for non-existent comment", async () => {
    expect((await api.del("/api/admin/comments/nonexistent-comment-id")).res.status).toBe(404);
  });

  it("cascades a real parent+children subtree and decrements post.comment_count", async () => {
    const previouslyEnabled = Boolean((await api.get("/api/settings")).data.commentsEnabled);
    const slug = uid("e2e-admin-comment-delete");

    try {
      if (!previouslyEnabled) {
        expect((await api.put("/api/settings", { commentsEnabled: true })).res.status).toBe(200);
      }

      const postRes = await api.post("/api/posts", {
        title: "E2E Admin Comment DELETE contract",
        slug,
        content: "Body",
        status: "published",
        comment_enabled: 1,
        published_at: Math.floor(Date.now() / 1000),
      });
      expect(postRes.res.status).toBe(201);
      const post = postRes.data;

      const parentRes = await api.post("/api/comments", {
        post_id: post.id,
        content: "parent",
        author_name: "R",
      });
      expect(parentRes.res.status).toBe(201);
      const parent = parentRes.data;

      for (const content of ["child-1", "child-2"]) {
        const child = await api.post("/api/comments", {
          post_id: post.id,
          parent_id: parent.id,
          content,
          author_name: "R",
        });
        expect(child.res.status).toBe(201);
      }

      const pre = await api.get(`/api/posts/${slug}`);
      expect(pre.res.status).toBe(200);
      expect(pre.data.comment_count).toBe(3);

      const del = await api.del(`/api/admin/comments/${parent.id}`);
      expect(del.res.status).toBe(200);
      expect(del.data.success).toBe(true);

      const after = await api.get(`/api/posts/${slug}`);
      expect(after.res.status).toBe(200);
      expect(after.data.comment_count).toBe(0);
    } finally {
      // Unconditional cleanup on unique slug so partial writes never leak a post.
      await api.del(`/api/posts/${slug}`);
      if (!previouslyEnabled) await api.put("/api/settings", { commentsEnabled: false });
    }
  });
});
