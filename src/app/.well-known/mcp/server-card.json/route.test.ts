import { describe, it, expect } from "vitest";
import pkg from "../../../../../package.json";
import { GET } from "./route";

describe("GET /.well-known/mcp/server-card.json", () => {
  it("returns 200 JSON with cache header and advertised MCP metadata", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/json");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=3600");
    await expect(res.json()).resolves.toEqual({
      serverInfo: { name: "firefly", version: pkg.version },
      transport: { type: "streamable-http", endpoint: "/api/mcp" },
      capabilities: { tools: true, resources: true, prompts: false },
    });
  });
});
