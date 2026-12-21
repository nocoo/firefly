import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { listAiAgents, createAiAgent, getAiAgentBySlug } from "@/data/entities/ai-agent";
import { getCategoryById } from "@/data/entities/category";
import { generateAgentPrompt } from "@/lib/ai-agent/prompt-generator";
import { SITE_URL } from "@/lib/seo";
import { parseIdentityFields } from "@/app/api/_lib/identity";

export const GET = withApi(async () => jsonResponse({ agents: await listAiAgents(getDb()) }), {
  auth: "session",
});

export const POST = withApi(
  async (request) => {
    const body = (await request.json()) as Record<string, unknown>;
    const parsed = parseIdentityFields(body, "create");
    if (!parsed.ok) return errorResponse(parsed.error, 400);
    if (typeof body.categoryId !== "string")
      return errorResponse("categoryId must be a string", 400);

    const db = getDb();
    if (await getAiAgentBySlug(db, parsed.slug)) {
      return errorResponse("An agent with this slug already exists", 400);
    }
    const category = await getCategoryById(db, body.categoryId);
    if (!category) return errorResponse("Category not found", 400);

    const agent = await createAiAgent(db, {
      name: parsed.name,
      slug: parsed.slug,
      description: parsed.description,
      categoryId: body.categoryId,
    });
    const prompt = generateAgentPrompt({
      agentName: agent.name,
      agentId: agent.id,
      categoryName: category.name,
      mcpUrl: `${SITE_URL}/api/mcp`,
    });

    return jsonResponse(
      { agent: { ...agent, category_name: category.name, category_slug: category.slug }, prompt },
      201,
    );
  },
  {
    auth: "session",
    onError: (err) =>
      err instanceof Error && err.message.includes("UNIQUE constraint")
        ? errorResponse("Agent slug already in use", 400)
        : null,
  },
);
