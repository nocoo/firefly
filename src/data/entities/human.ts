import type { Db } from "@/lib/db";
import type { Human, HumanWithMeta } from "@/models/types";
import { buildSetClauses, nowEpoch } from "@/data/core/sql";
import { invalidatePublicContent } from "@/data/core/public-cache";

export interface CreateHumanInput {
  name: string;
  slug: string;
  description?: string | null;
  email?: string | null;
  profilePublic?: boolean;
}

export interface UpdateHumanInput {
  name?: string;
  slug?: string;
  description?: string | null;
  email?: string | null;
  profilePublic?: boolean;
}

export interface DeleteHumanResult {
  success: boolean;
  reason?: "not_found" | "has_posts" | "is_default" | "last_human";
  postCount?: number;
}

const HUMAN_FIELDS: Record<string, string> = {
  name: "name",
  slug: "slug",
  description: "description",
  email: "email",
  profilePublic: "profile_public",
};

export function normalizeHumanEmail(email: string | null | undefined): string | null {
  if (email == null) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length === 0 ? null : trimmed;
}

export async function createHuman(db: Db, input: CreateHumanInput): Promise<Human> {
  const id = crypto.randomUUID();
  const now = nowEpoch();
  await db.execute(
    `INSERT INTO humans
      (id, name, slug, description, email, profile_public, avatar_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    [
      id,
      input.name,
      input.slug,
      input.description ?? null,
      normalizeHumanEmail(input.email),
      input.profilePublic ? 1 : 0,
      now,
      now,
    ],
  );
  invalidatePublicContent();
  const human = await getHumanById(db, id);
  if (!human) throw new Error(`Failed to retrieve human ${id} after creation`);
  return human;
}

export function getHumanById(db: Db, id: string): Promise<Human | null> {
  return db.firstOrNull<Human>("SELECT * FROM humans WHERE id = ?", [id]);
}

export function getHumanBySlug(db: Db, slug: string): Promise<Human | null> {
  return db.firstOrNull<Human>("SELECT * FROM humans WHERE slug = ?", [slug]);
}

export async function getHumanByEmail(db: Db, email: string): Promise<Human | null> {
  const normalized = normalizeHumanEmail(email);
  if (!normalized) return null;
  return db.firstOrNull<Human>("SELECT * FROM humans WHERE email = ?", [normalized]);
}

export async function listHumans(db: Db): Promise<HumanWithMeta[]> {
  const { results } = await db.query<HumanWithMeta>(
    `SELECT h.*, (SELECT COUNT(*) FROM posts p WHERE p.human_id = h.id) AS post_count,
            CASE WHEN s.default_human_id = h.id THEN 1 ELSE 0 END AS is_default
     FROM humans h LEFT JOIN site_settings s ON s.id = 1 ORDER BY h.name ASC`,
  );
  return results;
}

export async function updateHuman(
  db: Db,
  id: string,
  input: UpdateHumanInput,
): Promise<Human | null> {
  const normalized: Record<string, unknown> = { ...input };
  if (input.email !== undefined) normalized.email = normalizeHumanEmail(input.email);
  if (input.profilePublic !== undefined) normalized.profilePublic = input.profilePublic ? 1 : 0;

  const { setClauses, params } = buildSetClauses(normalized, HUMAN_FIELDS);
  if (setClauses.length === 0) return getHumanById(db, id);

  setClauses.push("updated_at = ?");
  params.push(nowEpoch(), id);
  await db.execute(`UPDATE humans SET ${setClauses.join(", ")} WHERE id = ?`, params);
  invalidatePublicContent();
  return getHumanById(db, id);
}

export async function updateHumanAvatarVersion(
  db: Db,
  id: string,
  version: string | null,
): Promise<void> {
  await db.execute("UPDATE humans SET avatar_version = ?, updated_at = ? WHERE id = ?", [
    version,
    nowEpoch(),
    id,
  ]);
  invalidatePublicContent();
}

export async function deleteHuman(db: Db, id: string): Promise<DeleteHumanResult> {
  if (!(await getHumanById(db, id))) return { success: false, reason: "not_found" };

  const totalRow = await db.firstOrNull<{ count: number }>("SELECT COUNT(*) AS count FROM humans");
  if ((totalRow?.count ?? 0) <= 1) return { success: false, reason: "last_human" };

  if ((await getDefaultHumanIdUncached(db)) === id) return { success: false, reason: "is_default" };

  const postRow = await db.firstOrNull<{ count: number }>(
    "SELECT COUNT(*) AS count FROM posts WHERE human_id = ?",
    [id],
  );
  const postCount = postRow?.count ?? 0;
  if (postCount > 0) return { success: false, reason: "has_posts", postCount };

  const meta = await db.execute("DELETE FROM humans WHERE id = ?", [id]);
  if (meta.changes > 0) invalidatePublicContent();
  return { success: meta.changes > 0 };
}

export async function getDefaultHumanIdUncached(db: Db): Promise<string | null> {
  const row = await db.firstOrNull<{ default_human_id: string | null }>(
    "SELECT default_human_id FROM site_settings WHERE id = 1",
  );
  return row?.default_human_id ?? null;
}

export async function getDefaultHuman(db: Db, defaultId?: string | null): Promise<Human | null> {
  const id = defaultId === undefined ? await getDefaultHumanIdUncached(db) : defaultId;
  return id ? getHumanById(db, id) : null;
}

export async function listPublicHumans(db: Db): Promise<Human[]> {
  const { results } = await db.query<Human>(
    "SELECT * FROM humans WHERE profile_public = 1 AND email IS NOT NULL",
  );
  return results;
}
