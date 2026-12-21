import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, notFoundResponse, withApi } from "@/lib/api";
import {
  getAiAgentById,
  getAiAgentBySlug,
  updateAiAgent,
  deleteAiAgent,
} from "@/data/entities/ai-agent";
import { getCategoryById } from "@/data/entities/category";
import { parseIdentityFields } from "@/app/api/_lib/identity";

type Params = { id: string };

async function withCategory(
  db: ReturnType<typeof getDb>,
  agent: NonNullable<Awaited<ReturnType<typeof getAiAgentById>>>,
) {
  const category = await getCategoryById(db, agent.category_id);
  return { ...agent, category_name: category?.name ?? null, category_slug: category?.slug ?? null };
}

export const GET = withApi<Params>(
  async (_req, { params }) => {
    const db = getDb();
    const agent = await getAiAgentById(db, (await params).id);
    return agent
      ? jsonResponse({ agent: await withCategory(db, agent) })
      : notFoundResponse("Agent");
  },
  { auth: "session" },
);

export const PATCH = withApi<Params>(
  async (request, { params }) => {
    const { id } = await params;
    const db = getDb();
    const existing = await getAiAgentById(db, id);
    if (!existing) return notFoundResponse("Agent");

    const parsed = parseIdentityFields((await request.json()) as Record<string, unknown>, "update");
    if (!parsed.ok) return errorResponse(parsed.error, 400);

    if (parsed.patch.slug !== undefined && parsed.patch.slug !== existing.slug) {
      if (await getAiAgentBySlug(db, parsed.patch.slug)) {
        return errorResponse("An agent with this slug already exists", 400);
      }
    }

    const updated = await updateAiAgent(db, id, parsed.patch);
    return updated
      ? jsonResponse({ agent: await withCategory(db, updated) })
      : notFoundResponse("Agent");
  },
  { auth: "session" },
);

export const DELETE = withApi<Params>(
  async (_req, { params }) => {
    const result = await deleteAiAgent(getDb(), (await params).id);
    if (!result.success) {
      if (result.postCount !== undefined && result.postCount > 0) {
        return errorResponse(
          `Cannot delete agent: ${result.postCount} post(s) still reference this agent. Reassign or delete those posts first.`,
          409,
        );
      }
      return notFoundResponse("Agent");
    }
    return jsonResponse({ success: true });
  },
  { auth: "session" },
);
