import type { Db } from "@/lib/db";
import type { Attachment } from "@/models/types";
import { nowEpoch } from "@/data/core/sql";

export interface CreateMediaInput {
  filename: string;
  r2Key: string;
  mimeType: string;
  size?: number;
  width?: number;
  height?: number;
  postId?: string;
}

export interface ListMediaOptions {
  page?: number;
  pageSize?: number;
  postId?: string;
  search?: string;
  mimeType?: string;
  year?: number;
  month?: number;
  sortBy?: "created_at" | "size" | "filename";
  sortOrder?: "asc" | "desc";
}

export interface ListMediaResult {
  media: Attachment[];
  total: number;
}

export interface YearCount {
  year: number;
  count: number;
}

const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 250;
const ALLOWED_SORT_COLUMNS = ["created_at", "size", "filename"] as const;
type AllowedSort = (typeof ALLOWED_SORT_COLUMNS)[number];

export async function listMedia(db: Db, opts: ListMediaOptions = {}): Promise<ListMediaResult> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, Math.min(MAX_PAGE_SIZE, opts.pageSize ?? DEFAULT_PAGE_SIZE));
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (opts.postId) {
    conditions.push("post_id = ?");
    params.push(opts.postId);
  }
  if (opts.search) {
    conditions.push("filename LIKE ?");
    params.push(`%${opts.search}%`);
  }
  if (opts.mimeType) {
    conditions.push("mime_type LIKE ?");
    params.push(`${opts.mimeType}%`);
  }
  if (opts.year) {
    const startMonth = opts.month ?? 1;
    const endMonth = opts.month ?? 12;
    const start = Math.floor(new Date(opts.year, startMonth - 1, 1).getTime() / 1000);
    const end = Math.floor(
      new Date(
        endMonth === 12 ? opts.year + 1 : opts.year,
        endMonth === 12 ? 0 : endMonth,
        1,
      ).getTime() / 1000,
    );
    conditions.push("created_at >= ? AND created_at < ?");
    params.push(start, end);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const sortBy: AllowedSort = ALLOWED_SORT_COLUMNS.includes(opts.sortBy as AllowedSort)
    ? (opts.sortBy as AllowedSort)
    : "created_at";
  const sortOrder = opts.sortOrder === "asc" ? "ASC" : "DESC";

  const countRow = await db.firstOrNull<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM attachments ${where}`,
    params,
  );
  const { results } = await db.query<Attachment>(
    `SELECT * FROM attachments ${where} ORDER BY ${sortBy} ${sortOrder} LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize],
  );
  return { media: results, total: countRow?.cnt ?? 0 };
}

export function getMediaById(db: Db, id: string): Promise<Attachment | null> {
  return db.firstOrNull<Attachment>("SELECT * FROM attachments WHERE id = ?", [id]);
}

export async function createMedia(db: Db, input: CreateMediaInput): Promise<Attachment> {
  const id = crypto.randomUUID();
  await db.execute(
    `INSERT INTO attachments (id, filename, r2_key, mime_type, size, width, height, post_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.filename,
      input.r2Key,
      input.mimeType,
      input.size ?? null,
      input.width ?? null,
      input.height ?? null,
      input.postId ?? null,
      nowEpoch(),
    ],
  );
  const attachment = await getMediaById(db, id);
  if (!attachment) throw new Error(`Failed to retrieve Attachment ${id} after creation`);
  return attachment;
}

export async function deleteMedia(db: Db, id: string): Promise<boolean> {
  const meta = await db.execute("DELETE FROM attachments WHERE id = ?", [id]);
  return meta.changes > 0;
}

export async function associateMedia(db: Db, mediaIds: string[], postId: string): Promise<number> {
  if (mediaIds.length === 0) return 0;
  const placeholders = mediaIds.map(() => "?").join(", ");
  const result = await db.execute(
    `UPDATE attachments SET post_id = ? WHERE id IN (${placeholders}) AND post_id IS NULL`,
    [postId, ...mediaIds],
  );
  return result.changes;
}

export async function listMediaYears(db: Db): Promise<YearCount[]> {
  const { results } = await db.query<YearCount>(
    `SELECT CAST(strftime('%Y', created_at, 'unixepoch') AS INTEGER) AS year, COUNT(*) AS count
     FROM attachments GROUP BY year ORDER BY year DESC`,
  );
  return results;
}
