import type { Db } from "@/lib/db";
import type { AiAgent, AiAgentWithCategory } from "@/models/types";
import { buildSetClauses, nowEpoch } from "@/data/core/sql";
import { invalidatePublicContent } from "@/data/core/public-cache";

export interface CreateAiAgentInput {
  name: string;
  slug: string;
  description?: string | null;
  categoryId: string;
}

export interface UpdateAiAgentInput {
  name?: string;
  slug?: string;
  description?: string | null;
}

export interface DeleteAiAgentResult {
  success: boolean;
  postCount?: number;
}

const AI_AGENT_FIELDS: Record<string, string> = {
  name: "name",
  slug: "slug",
  description: "description",
};

export async function createAiAgent(db: Db, input: CreateAiAgentInput): Promise<AiAgent> {
  const id = crypto.randomUUID();
  const now = nowEpoch();
  await db.execute(
    `INSERT INTO ai_agents (id, name, slug, description, category_id, avatar_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
    [id, input.name, input.slug, input.description ?? null, input.categoryId, now, now],
  );
  invalidatePublicContent();
  const agent = await getAiAgentById(db, id);
  if (!agent) throw new Error(`Failed to retrieve ai_agent ${id} after creation`);
  return agent;
}

export function getAiAgentById(db: Db, id: string): Promise<AiAgent | null> {
  return db.firstOrNull<AiAgent>("SELECT * FROM ai_agents WHERE id = ?", [id]);
}

export function getAiAgentBySlug(db: Db, slug: string): Promise<AiAgent | null> {
  return db.firstOrNull<AiAgent>("SELECT * FROM ai_agents WHERE slug = ?", [slug]);
}

export async function listAiAgents(db: Db): Promise<AiAgentWithCategory[]> {
  const { results } = await db.query<AiAgentWithCategory>(
    `SELECT a.*, c.name AS category_name, c.slug AS category_slug,
            (SELECT COUNT(*) FROM posts p WHERE p.ai_agent_id = a.id) AS post_count
     FROM ai_agents a JOIN categories c ON a.category_id = c.id ORDER BY a.name ASC`,
  );
  return results;
}

export async function updateAiAgent(
  db: Db,
  id: string,
  input: UpdateAiAgentInput,
): Promise<AiAgent | null> {
  const { setClauses, params } = buildSetClauses(input, AI_AGENT_FIELDS);
  if (setClauses.length === 0) return getAiAgentById(db, id);
  setClauses.push("updated_at = ?");
  params.push(nowEpoch(), id);
  await db.execute(`UPDATE ai_agents SET ${setClauses.join(", ")} WHERE id = ?`, params);
  invalidatePublicContent();
  return getAiAgentById(db, id);
}

export async function updateAvatarVersion(
  db: Db,
  id: string,
  version: string | null,
): Promise<void> {
  await db.execute("UPDATE ai_agents SET avatar_version = ?, updated_at = ? WHERE id = ?", [
    version,
    nowEpoch(),
    id,
  ]);
  invalidatePublicContent();
}

export async function deleteAiAgent(db: Db, id: string): Promise<DeleteAiAgentResult> {
  const countRow = await db.firstOrNull<{ count: number }>(
    "SELECT COUNT(*) AS count FROM posts WHERE ai_agent_id = ?",
    [id],
  );
  const postCount = countRow?.count ?? 0;
  if (postCount > 0) return { success: false, postCount };
  const meta = await db.execute("DELETE FROM ai_agents WHERE id = ?", [id]);
  if (meta.changes > 0) invalidatePublicContent();
  return { success: meta.changes > 0 };
}
