import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { APP_VERSION } from "@/lib/version";
import type { Db } from "@/lib/db";
import { registerEntity, type ToolContext } from "./framework";
import { tagEntity } from "./entities/tag";
import { categoryEntity } from "./entities/category";
import { postEntity } from "./entities/post";
import { authorPostEntity } from "./entities/author-post";

export interface McpServerContext {
  type: "full" | "author";
  userEmail: string;
}

export function createMcpServer(db: Db, context?: McpServerContext): McpServer {
  const server = new McpServer({ name: "firefly", version: APP_VERSION });
  const ctx: ToolContext = { db };

  if (context?.type === "author") {
    registerEntity(server, authorPostEntity, ctx);
    registerEntity(server, tagEntity, ctx, { disabledOps: ["update", "delete"] });
    return server;
  }

  registerEntity(server, tagEntity, ctx);
  registerEntity(server, categoryEntity, ctx);
  registerEntity(server, postEntity, ctx);
  return server;
}
