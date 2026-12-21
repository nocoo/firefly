import { describe, it, expect, vi, beforeEach } from "bun:test";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMockDb } from "@/data/core/test-utils";
import type { Db } from "@/lib/db";
import { createMcpServer, type McpServerContext } from "./server";

vi.mock("@/data/entities/tag", () => {
  const t = { id: "t-1", name: "TypeScript", slug: "typescript" };
  return {
    listTags: vi.fn(async () => [t]),
    getTagById: vi.fn(),
    getTagBySlug: vi.fn(),
    createTag: vi.fn(),
    updateTag: vi.fn(),
    deleteTag: vi.fn(),
  };
});
vi.mock("@/data/entities/category", () => {
  const c = { id: "c-1", name: "Tech", slug: "tech" };
  return {
    listCategories: vi.fn(async () => [c]),
    getCategoryById: vi.fn(),
    getCategoryBySlug: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
  };
});
vi.mock("@/data/entities/post", () => {
  const p = {
    id: "p-1",
    title: "Hello World",
    slug: "hello-world",
    content: "Body text",
    published_at: 0,
    featured_image: null,
  };
  return {
    listPosts: vi.fn(async () => ({ posts: [p], total: 1 })),
    getPostById: vi.fn(async (_: unknown, id: string) => (id === "p-1" ? p : null)),
    getPostBySlug: vi.fn(async (_: unknown, s: string) => (s === "hello-world" ? p : null)),
    getPostTags: vi.fn(async () => [{ id: "t-1", name: "TypeScript", slug: "typescript" }]),
  };
});
vi.mock("@/services/post-service", () => ({
  PostService: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/services/ai", () => ({ generateExcerpt: vi.fn(), summarizeUnfurl: vi.fn() }));
vi.mock("@/services/unfurl", () => ({ unfurlUrl: vi.fn(), UnfurlError: class extends Error {} }));

const HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};
const INIT = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "t", version: "0" },
  },
};
const rpcReq = (body: unknown, sid?: string) =>
  new Request("http://localhost/mcp", {
    method: "POST",
    headers: sid ? { ...HEADERS, "mcp-session-id": sid } : HEADERS,
    body: JSON.stringify(body),
  });

async function withSession(
  db: Db,
  context: McpServerContext | undefined,
  fn: (s: {
    listTools: () => Promise<Array<{ name: string; inputSchema: Record<string, unknown> }>>;
    callTool: (name: string, args?: Record<string, unknown>) => Promise<Record<string, any>>;
  }) => Promise<void>,
) {
  const server = createMcpServer(db, context);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => `sess-${Math.random()}`,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const send = (body: unknown, sid?: string) => transport.handleRequest(rpcReq(body, sid));
  try {
    const sid = (await send(INIT)).headers.get("mcp-session-id")!;
    await send({ jsonrpc: "2.0", method: "notifications/initialized" }, sid);
    await fn({
      listTools: async () =>
        (await (await send({ jsonrpc: "2.0", id: 2, method: "tools/list" }, sid)).json()).result
          .tools,
      callTool: async (name, args = {}) =>
        (
          await send(
            { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name, arguments: args } },
            sid,
          )
        ).json(),
    });
  } finally {
    await transport.close();
    await server.close();
  }
}

const FULL_TOOLS =
  "create_category create_post create_tag delete_category delete_post delete_tag export_post generate_excerpt get_category get_post get_tag list_categories list_posts list_tags unfurl_reference update_category update_post update_tag".split(
    " ",
  );
const AUTHOR_TOOLS =
  "create_post create_tag delete_post get_post get_tag list_posts list_tags update_post".split(" ");

describe("createMcpServer", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("handles stateless initialize request", async () => {
    const server = createMcpServer(db);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await server.connect(transport);
    const res = await transport.handleRequest(rpcReq(INIT));
    expect(res.status).toBe(200);
    expect((await res.json()).result.serverInfo.name).toBe("firefly");
    await transport.close();
    await server.close();
  });

  it.each<[string, McpServerContext | undefined]>([
    ["default (undefined)", undefined],
    ["full scope", { type: "full", userEmail: "admin@example.com" }],
  ])("registers 18 tools with schemas for %s", async (_label, ctx) => {
    await withSession(db, ctx, async ({ listTools }) => {
      const tools = await listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(FULL_TOOLS);

      const s = Object.fromEntries(tools.map((t) => [t.name, t.inputSchema]));
      expect(s.create_post.required).toEqual(expect.arrayContaining(["title", "slug", "content"]));
      expect(s.list_posts.properties).toHaveProperty("include");
      expect(s.export_post.required).toEqual(["format"]);
      expect(s.export_post.properties).toMatchObject({
        format: { type: "string", enum: ["wechat", "website"] },
      });
      expect(s.update_post.properties).toMatchObject({
        id: { type: "string" },
        slug: { type: "string" },
      });
    });
  });

  it("handles JSON-RPC tool calls (success + error smoke)", async () => {
    await withSession(db, undefined, async ({ callTool }) => {
      const parseOk = (r: Record<string, any>) => {
        expect(r.error).toBeUndefined();
        expect(r.result.isError).toBeUndefined();
        return JSON.parse(r.result.content[0].text);
      };

      expect(parseOk(await callTool("list_posts"))).toMatchObject({ total: 1 });
      expect(parseOk(await callTool("get_post", { slug: "hello-world" }))).toMatchObject({
        id: "p-1",
      });
      expect(parseOk(await callTool("list_tags"))).toHaveLength(1);
      expect(parseOk(await callTool("list_categories"))).toHaveLength(1);
      expect(
        parseOk(await callTool("export_post", { slug: "hello-world", format: "website" })),
      ).toMatchObject({
        format: "website",
        url: "https://lizheng.blog/hello-world",
      });

      const missing = await callTool("get_post", { slug: "nope" });
      expect(missing.result.isError).toBe(true);
      expect(missing.result.content[0].text).toContain("not found");

      const badFmt = await callTool("export_post", { id: "p-1", format: "html" });
      expect(badFmt.result?.isError || badFmt.error).toBeTruthy();
    });
  });

  it("isolates author scope to 8 tools without admin extra tools or status/category_id", async () => {
    await withSession(
      db,
      { type: "author", userEmail: "author@example.com" },
      async ({ listTools, callTool }) => {
        const tools = await listTools();
        expect(tools.map((t) => t.name).sort()).toEqual(AUTHOR_TOOLS);

        for (const name of ["create_post", "update_post"]) {
          const props = tools.find((t) => t.name === name)?.inputSchema.properties ?? {};
          expect(props).not.toHaveProperty("status");
          expect(props).not.toHaveProperty("category_id");
        }

        const denied = await callTool("export_post", { id: "p-1", format: "website" });
        expect(denied.result?.isError || denied.error).toBeTruthy();
      },
    );
  });
});
