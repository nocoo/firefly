import { getDb } from "@/lib/db";
import { errorResponse } from "@/lib/api";
import { validateMcpToken, validateOrigin } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

export async function POST(request: Request) {
  const originError = validateOrigin(
    request.headers.get("origin"),
    process.env.AUTH_URL ?? "http://localhost:3000",
  );
  if (originError) return errorResponse(originError.error, originError.status);

  const db = getDb();
  const authResult = await validateMcpToken(db, request.headers.get("authorization"));
  if (!authResult.valid) return errorResponse(authResult.error, authResult.status);

  const server = createMcpServer(db, {
    type: authResult.token.scope === "author" ? "author" : "full",
    userEmail: authResult.token.user_email,
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });

  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    transport.close().catch(() => undefined);
    server.close().catch(() => undefined);
  }
}

export function GET() {
  return errorResponse("SSE transport not supported. Use Streamable HTTP (POST).", 405);
}

export function DELETE() {
  return errorResponse("Session termination not supported in stateless mode.", 405);
}
