import { getDb } from "@/lib/db";
import { jsonResponse, notFoundResponse, withApi } from "@/lib/api";
import { getAiAgentById } from "@/data/entities/ai-agent";
import { getCategoryById } from "@/data/entities/category";
import { generateAgentPrompt } from "@/lib/ai-agent/prompt-generator";

export const GET = withApi<{ id: string }>(
  async (_req, { params }) => {
    const db = getDb();
    const agent = await getAiAgentById(db, (await params).id);
    if (!agent) return notFoundResponse("Agent");

    const category = await getCategoryById(db, agent.category_id);
    const siteUrl = process.env.AUTH_URL ?? "http://localhost:3000";
    return jsonResponse({
      prompt: generateAgentPrompt({
        agentName: agent.name,
        agentId: agent.id,
        categoryName: category?.name ?? "Unknown",
        mcpUrl: `${siteUrl}/api/mcp`,
      }),
    });
  },
  { auth: "session", fallbackMessage: "Failed to generate prompt" },
);
