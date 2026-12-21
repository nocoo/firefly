import { renderPostExport } from "../../src/lib/post-export";
import { api, uid } from "./client";

const MCP_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};
const AUTH_BASE = {
  response_type: "code",
  client_id: "test_client",
  redirect_uri: "http://localhost:9999/callback",
  code_challenge: "test_challenge",
  code_challenge_method: "S256",
  state: "test_state",
};
const authQs = (extra: Record<string, string>) =>
  new URLSearchParams({ ...AUTH_BASE, ...extra }).toString();

async function seedToken(client_name = "e2e-test"): Promise<{ id: string; access_token: string }> {
  const { res, data } = await api.post("/api/mcp/tokens", { client_name });
  expect(res.status).toBe(201);
  return data;
}

const mcpRpc = (method: string, params: Record<string, unknown> | undefined, token?: string) =>
  api.post(
    "/api/mcp",
    { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) },
    { headers: { ...MCP_HEADERS, ...(token ? { Authorization: `Bearer ${token}` } : {}) } },
  );

async function callTool(name: string, args: Record<string, unknown>, token: string) {
  const { res, data } = await mcpRpc("tools/call", { name, arguments: args }, token);
  expect(res.status).toBe(200);
  return data.result;
}

describe.concurrent("MCP Metadata, Registration, Token Exchange & Auth", () => {
  it("GET /.well-known/oauth-authorization-server returns valid metadata", async () => {
    const { res, data } = await api.get("/.well-known/oauth-authorization-server");
    expect(res.status).toBe(200);
    expect(data.issuer).toBeTruthy();
    expect(data.authorization_endpoint).toContain("/api/mcp/authorize");
    expect(data.token_endpoint).toContain("/api/mcp/token");
    expect(data.registration_endpoint).toContain("/api/mcp/register");
    expect(data.response_types_supported).toContain("code");
    expect(data.code_challenge_methods_supported).toContain("S256");
  });

  it("POST /api/mcp/register registers valid client and rejects bad inputs", async () => {
    const { res, data } = await api.post("/api/mcp/register", {
      client_name: "E2E Test Client",
      redirect_uris: ["http://localhost:9999/callback"],
    });
    expect(res.status).toBe(201);
    expect(data.client_id).toMatch(/^firefly_mcp_/);
    expect(data.client_name).toBe("E2E Test Client");
    expect(data.redirect_uris).toContain("http://localhost:9999/callback");

    expect(
      (await api.post("/api/mcp/register", { redirect_uris: ["http://localhost:9999/callback"] }))
        .res.status,
    ).toBe(400);
    const bad = await api.post("/api/mcp/register", {
      client_name: "Bad Client",
      redirect_uris: ["https://evil.com/callback"],
    });
    expect(bad.res.status).toBe(400);
    expect(bad.data.error).toContain("loopback");
  });

  it.each([
    [{ grant_type: "password" }, "unsupported_grant_type"],
    [
      {
        grant_type: "authorization_code",
        code: "invalid_code_xyz",
        redirect_uri: "http://localhost:9999/callback",
        client_id: "fake_client",
        code_verifier: "fake_verifier",
      },
      "invalid_grant",
    ],
  ])("POST /api/mcp/token rejects %o with %s", async (fields, expectedError) => {
    const { res, data } = await api.post("/api/mcp/token", new URLSearchParams(fields));
    expect(res.status).toBe(400);
    expect(data.error).toBe(expectedError);
  });

  it.each([undefined, "invalid_token_xyz"])(
    "POST /api/mcp returns 401 for token %s",
    async (tok) => {
      const { res, data } = await mcpRpc("tools/list", undefined, tok);
      expect(res.status).toBe(401);
      expect(data.error).toContain("Invalid");
    },
  );

  it("GET /api/mcp returns 405", async () => {
    expect((await api.get("/api/mcp")).res.status).toBe(405);
  });
});

describe.concurrent("MCP Main Endpoint — Tool Calls", () => {
  let tokenId: string;
  let token: string;

  beforeAll(async () => {
    const seed = await seedToken("e2e-mcp-tools");
    tokenId = seed.id;
    token = seed.access_token;
  });

  afterAll(async () => {
    await api.del(`/api/mcp/tokens/${tokenId}`);
  });

  it("initialize + tools/list returns 18 tools", async () => {
    const init = await mcpRpc(
      "initialize",
      {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "e2e-test", version: "1.0.0" },
      },
      token,
    );
    expect(init.res.status).toBe(200);
    expect(init.data.result.serverInfo.name).toBe("firefly");

    const list = await mcpRpc("tools/list", undefined, token);
    expect(list.res.status).toBe(200);
    expect(list.data.result.tools).toHaveLength(18);
    const names = list.data.result.tools.map((t: { name: string }) => t.name);
    for (const n of ["list_posts", "create_post", "list_tags", "list_categories", "export_post"])
      expect(names).toContain(n);
  });

  it("export_post returns WeChat and website formats by id and slug without changing the post", async () => {
    const slug = uid("e2e-post-export");
    const created = await callTool(
      "create_post",
      {
        title: "E2E WeChat export",
        slug,
        status: "draft",
        excerpt: "Export summary",
        content:
          "## Heading\n\n[Reference](https://example.com/?a=1&b=2)\n\n![Image](https://example.com/body.png)\n\n[Root](/guide) [Parent](../notes) [Section](#part)\n\nLine one  \nLine two\n\n7. Seven\n8. Eight\n\n[**Unsafe**](<java\tscript:alert(1)>)",
        featured_image: "https://example.com/cover.png",
      },
      token,
    );
    expect(created.isError).toBeUndefined();
    try {
      const before = JSON.parse((await callTool("get_post", { slug }, token)).content[0].text);
      for (const idArg of [{ id: before.id }, { slug }]) {
        const wx = await callTool("export_post", { ...idArg, format: "wechat" }, token);
        expect(wx.isError).toBeUndefined();
        const wxData = JSON.parse(wx.content[0].text);
        expect(wxData).toEqual({
          id: before.id,
          slug,
          format: "wechat",
          html: renderPostExport(before, "wechat").html,
        });
        for (const s of ["wechat-footnotes", "wechat-featured-image", 'style="'])
          expect(wxData.html).toContain(s);

        const web = await callTool("export_post", { ...idArg, format: "website" }, token);
        expect(web.isError).toBeUndefined();
        expect(JSON.parse(web.content[0].text)).toEqual({
          id: before.id,
          slug,
          format: "website",
          title: "E2E WeChat export",
          url: `https://lizheng.blog/${slug}`,
          cover: "https://example.com/cover.png",
          html:
            '<h2>Heading</h2>\n<p><a href="https://example.com/?a=1&amp;b=2">Reference</a></p>\n<p>[图片 1]</p>\n' +
            `<p><a href="https://lizheng.blog/guide">Root</a> <a href="https://lizheng.blog/notes">Parent</a> <a href="https://lizheng.blog/${slug}#part">Section</a></p>\n` +
            '<p>Line one<br>Line two</p>\n<ol start="7">\n<li>Seven</li>\n<li>Eight</li>\n</ol>\n<p><strong>Unsafe</strong></p>',
          images: [{ index: 1, url: "https://example.com/body.png", alt: "Image", position: 2 }],
        });
      }
      expect((await callTool("export_post", { slug, format: "html" }, token)).isError).toBe(true);
      expect(JSON.parse((await callTool("get_post", { slug }, token)).content[0].text)).toEqual(
        before,
      );
    } finally {
      await callTool("delete_post", { slug }, token);
    }
  });

  it("list_tags, create_post, get_post by ID, and delete_post round trip", async () => {
    const tagsRes = await callTool("list_tags", {}, token);
    expect(tagsRes.content[0].type).toBe("text");
    expect(Array.isArray(JSON.parse(tagsRes.content[0].text))).toBe(true);

    const slug = uid("e2e-mcp-post");
    const created = await callTool(
      "create_post",
      { title: "E2E MCP Post", slug, content: "Created via MCP", status: "draft" },
      token,
    );
    expect(created.isError).toBeUndefined();
    const post = JSON.parse(created.content[0].text);
    expect(post.slug).toBe(slug);

    const fetched = await callTool("get_post", { id: post.id }, token);
    expect(fetched.isError).toBeUndefined();
    expect(JSON.parse(fetched.content[0].text)).toMatchObject({ id: post.id, slug });
    expect((await callTool("delete_post", { id: post.id }, token)).isError).toBeUndefined();

    const bothErr = await callTool("get_post", { id: "fake-id", slug: "fake-slug" }, token);
    expect(bothErr.isError).toBe(true);
    expect(bothErr.content[0].text).toContain("not both");
  });

  it("create_post rejects invalid podcast_url and persists valid episode URL", async () => {
    const slug = uid("e2e-podcast");
    const episode = "https://his.fm/episodes/manager-notes/what-the-reorg-did-not-write";
    const bad = await callTool(
      "create_post",
      {
        title: "Podcast",
        slug,
        content: "body",
        status: "draft",
        podcast_url: "https://example.com/not-hisfm",
      },
      token,
    );
    expect(bad.isError).toBe(true);

    const ok = await callTool(
      "create_post",
      { title: "Podcast", slug, content: "body", status: "draft", podcast_url: episode },
      token,
    );
    expect(ok.isError).toBeUndefined();
    expect(JSON.parse(ok.content[0].text).podcast_url).toBe(episode);
    await callTool("delete_post", { slug }, token);
  });

  it("list_posts omits content by default and includes content with include: ['full']", async () => {
    const slug = uid("e2e-proj");
    const content = "Projection content body";
    await callTool(
      "create_post",
      { title: "E2E Projection", slug, content, status: "draft" },
      token,
    );
    try {
      const def = JSON.parse(
        (await callTool("list_posts", { query: slug }, token)).content[0].text,
      );
      expect(def).toHaveProperty("total");
      const slim = def.posts.find((p: any) => p.slug === slug);
      expect(slim).toBeDefined();
      expect(slim).not.toHaveProperty("content");
      expect(slim).not.toHaveProperty("content_html");
      expect(slim).toHaveProperty("title");

      const full = JSON.parse(
        (await callTool("list_posts", { include: ["full"], query: slug }, token)).content[0].text,
      );
      expect(full.posts.find((p: any) => p.slug === slug)?.content).toBe(content);
    } finally {
      await callTool("delete_post", { slug }, token);
    }
  });
});

describe("MCP Admin Token API", () => {
  it("lists tokens and handles revoke, permanent delete, bulk delete, and revoked_count", async () => {
    const list = await api.get("/api/mcp/tokens");
    expect(list.res.status).toBe(200);
    expect(Array.isArray(list.data)).toBe(true);

    const t1 = await seedToken("e2e-lifecycle");
    expect(t1.access_token).toMatch(/^firefly_at_/);
    expect(t1.id).toBeTruthy();

    expect((await api.del(`/api/mcp/tokens/${t1.id}?action=delete`)).res.status).toBe(404);
    expect((await api.del(`/api/mcp/tokens/${t1.id}`)).res.status).toBe(200);
    expect((await mcpRpc("tools/list", undefined, t1.access_token)).res.status).toBe(401);

    const cnt = await api.get("/api/mcp/tokens?revoked_count=true");
    expect(cnt.res.status).toBe(200);
    expect(cnt.data.revoked_count).toBeGreaterThanOrEqual(1);

    const perm = await api.del(`/api/mcp/tokens/${t1.id}?action=delete`);
    expect(perm.res.status).toBe(200);
    expect(perm.data.action).toBe("deleted");
    expect(
      (await api.get("/api/mcp/tokens")).data.find((t: any) => t.id === t1.id),
    ).toBeUndefined();

    const [b1, b2] = await Promise.all([seedToken("e2e-bulk-1"), seedToken("e2e-bulk-2")]);
    await Promise.all([api.del(`/api/mcp/tokens/${b1.id}`), api.del(`/api/mcp/tokens/${b2.id}`)]);
    const bulk = await api.del("/api/mcp/tokens");
    expect(bulk.res.status).toBe(200);
    expect(bulk.data.deleted).toBeGreaterThanOrEqual(2);
    expect(
      (await api.get("/api/mcp/tokens")).data.find((t: any) => t.id === b1.id || t.id === b2.id),
    ).toBeUndefined();
  });
});

describe.concurrent("MCP OAuth Authorize & Callback — Error Paths", () => {
  it.each([
    ["", 400, "Missing required parameters"],
    [authQs({ response_type: "token" }), 400, "response_type must be 'code'"],
    [authQs({ code_challenge_method: "plain" }), 400, "code_challenge_method must be 'S256'"],
    [authQs({ scope: "invalid_scope" }), 400, "Invalid scope"],
    [authQs({ client_id: "nonexistent_client_xyz" }), 401, "Unknown client_id"],
  ])("GET /api/mcp/authorize?%s returns %i", async (qs, status, errMsg) => {
    const { res, data } = await api.get(`/api/mcp/authorize${qs ? `?${qs}` : ""}`, {
      redirect: "manual",
    });
    expect(res.status).toBe(status);
    expect(data.error).toContain(errMsg);
  });

  it("rejects mismatched redirect_uri and bad callback state", async () => {
    const { data: client } = await api.post("/api/mcp/register", {
      client_name: "E2E Redirect Test",
      redirect_uris: ["http://localhost:9999/callback"],
    });
    const badRedir = await api.get(
      `/api/mcp/authorize?${authQs({ client_id: client.client_id, redirect_uri: "http://localhost:8888/different" })}`,
      { redirect: "manual" },
    );
    expect(badRedir.res.status).toBe(400);
    expect(badRedir.data.error).toContain("redirect_uri does not match");

    const missing = await api.get("/api/mcp/callback", { redirect: "manual" });
    expect(missing.res.status).toBe(400);
    expect(missing.data.error).toContain("Missing state parameter");

    const invalid = await api.get("/api/mcp/callback?state=invalid_state_xyz", {
      redirect: "manual",
    });
    expect([400, 401, 403]).toContain(invalid.res.status);
  });
});
