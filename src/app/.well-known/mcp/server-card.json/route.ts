import pkg from "../../../../../package.json";

export function GET() {
  return new Response(
    JSON.stringify({
      serverInfo: { name: "firefly", version: pkg.version },
      transport: { type: "streamable-http", endpoint: "/api/mcp" },
      capabilities: { tools: true, resources: true, prompts: false },
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
    },
  );
}
