import type { Db } from "@/lib/db";
import type { Comment, CommentTree } from "@/models/types";
import { nowEpoch } from "@/data/core/sql";
import { invalidatePostCaches } from "./post";

export interface CreateCommentInput {
  postId: string;
  authorName: string;
  content: string;
  parentId?: string | null;
  authorEmail?: string | null;
  authorUrl?: string | null;
}

export async function listCommentsByPost(db: Db, postId: string): Promise<Comment[]> {
  const { results } = await db.query<Comment>(
    "SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC",
    [postId],
  );
  return results;
}

export function buildCommentTree(comments: Comment[]): CommentTree[] {
  const map = new Map<string, CommentTree>();
  const roots: CommentTree[] = [];
  for (const c of comments) map.set(c.id, { ...c, children: [] });
  for (const node of map.values()) {
    const parent = node.parent_id ? map.get(node.parent_id) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

export async function createComment(db: Db, input: CreateCommentInput): Promise<Comment> {
  const id = crypto.randomUUID();
  const createdAt = nowEpoch();
  const parentId = input.parentId ?? null;
  const authorEmail = input.authorEmail ?? null;
  const authorUrl = input.authorUrl ?? null;

  await db.execute(
    `INSERT INTO comments (
       id, post_id, parent_id, author_name, author_email, author_url, content, wp_id, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    [
      id,
      input.postId,
      parentId,
      input.authorName,
      authorEmail,
      authorUrl,
      input.content,
      createdAt,
    ],
  );
  try {
    await db.execute("UPDATE posts SET comment_count = comment_count + 1 WHERE id = ?", [
      input.postId,
    ]);
  } finally {
    invalidatePostCaches();
  }

  return {
    id,
    post_id: input.postId,
    parent_id: parentId,
    author_name: input.authorName,
    author_email: authorEmail,
    author_url: authorUrl,
    content: input.content,
    wp_id: null,
    created_at: createdAt,
  };
}

export async function deleteComment(db: Db, commentId: string): Promise<boolean> {
  const comment = await db.firstOrNull<Comment>("SELECT * FROM comments WHERE id = ?", [commentId]);
  if (!comment) return false;

  // Walk descendants in JS because the Worker /api/v1/query gate rejects WITH CTEs (STU-2497).
  const { results } = await db.query<{ id: string; parent_id: string | null }>(
    "SELECT id, parent_id FROM comments WHERE post_id = ?",
    [comment.post_id],
  );
  const childrenByParent = new Map<string, string[]>();
  for (const r of results) {
    if (!r.parent_id) continue;
    const bucket = childrenByParent.get(r.parent_id);
    if (bucket) bucket.push(r.id);
    else childrenByParent.set(r.parent_id, [r.id]);
  }
  const seen = new Set([commentId]);
  const queue = [commentId];
  for (const id of queue) {
    for (const kid of childrenByParent.get(id) ?? []) {
      if (!seen.has(kid)) {
        seen.add(kid);
        queue.push(kid);
      }
    }
  }

  await db.execute("DELETE FROM comments WHERE id = ?", [commentId]);
  try {
    await db.execute("UPDATE posts SET comment_count = MAX(0, comment_count - ?) WHERE id = ?", [
      seen.size,
      comment.post_id,
    ]);
  } finally {
    invalidatePostCaches();
  }
  return true;
}
