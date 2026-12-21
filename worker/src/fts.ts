const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
const FTS5_SPECIAL = /[":(){}^+\-~|]/g;

export function segmentText(text: string): string {
  if (!text) return "";
  return [...segmenter.segment(text)]
    .filter((s) => s.isWordLike)
    .map((s) => s.segment.toLowerCase())
    .join(" ");
}

function tokenizeUnquoted(text: string): string[] {
  const result: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const hasPrefix = word.endsWith("*");
    const raw = hasPrefix ? word.slice(0, -1) : word;
    // Replace FTS5 special chars with spaces before segmentation so ICU MidLetter rules don't fuse terms.
    const tokens = segmentText(raw.replace(FTS5_SPECIAL, " ")).split(/\s+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      result.push(hasPrefix && i === tokens.length - 1 ? `"${tokens[i]}"*` : `"${tokens[i]}"`);
    }
  }
  return result;
}

export function sanitizeFtsQuery(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";

  const parts: string[] = [];
  const phraseRe = /"([^"]+)"/g;
  let lastIndex = 0;
  let match = phraseRe.exec(trimmed);

  while (match !== null) {
    const before = trimmed.slice(lastIndex, match.index).trim();
    if (before) parts.push(...tokenizeUnquoted(before));

    const phraseTokens = segmentText(match[1]).split(/\s+/).filter(Boolean);
    if (phraseTokens.length > 0) parts.push(`"${phraseTokens.join(" ")}"`);

    lastIndex = phraseRe.lastIndex;
    match = phraseRe.exec(trimmed);
  }

  const tail = trimmed.slice(lastIndex).trim();
  if (tail) parts.push(...tokenizeUnquoted(tail));

  return parts.filter(Boolean).join(" ");
}

function clampPositive(value: number, fallback: number, max?: number): number {
  if (!Number.isFinite(value) || value < 1) return fallback;
  const clamped = Math.floor(value);
  return max ? Math.min(clamped, max) : clamped;
}

interface FtsSyncBody {
  action: "upsert" | "delete";
  postId?: string;
  title?: string;
  content?: string;
  excerpt?: string;
  rowid?: number;
}

interface FtsSearchBody {
  query: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

type FtsSearchResult = Record<string, unknown> & { id: string; search_snippet?: string };

export async function handleFtsSync(body: unknown, db: D1Database): Promise<Response> {
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { action, postId, title, content, excerpt, rowid } = body as FtsSyncBody;

  if (action === "delete") {
    if (rowid == null) {
      return Response.json({ error: "rowid is required for delete" }, { status: 400 });
    }
    await db.prepare("DELETE FROM posts_fts WHERE rowid = ?").bind(rowid).run();
    return Response.json({ ok: true, action: "delete", rowid });
  }

  if (action === "upsert") {
    if (!postId) {
      return Response.json({ error: "postId is required for upsert" }, { status: 400 });
    }

    const row = await db
      .prepare("SELECT rowid FROM posts WHERE id = ?")
      .bind(postId)
      .first<{ rowid: number }>();
    if (!row) {
      return Response.json({ error: `Post ${postId} not found` }, { status: 404 });
    }

    await db.batch([
      db.prepare("DELETE FROM posts_fts WHERE rowid = ?").bind(row.rowid),
      db
        .prepare("INSERT INTO posts_fts(rowid, title, content, excerpt) VALUES (?, ?, ?, ?)")
        .bind(
          row.rowid,
          segmentText(title ?? ""),
          segmentText(content ?? ""),
          segmentText(excerpt ?? ""),
        ),
    ]);
    return Response.json({ ok: true, action: "upsert", postId });
  }

  return Response.json({ error: `Unknown action: ${action}` }, { status: 400 });
}

export async function handleFtsSearch(body: unknown, db: D1Database): Promise<Response> {
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { query, status, page: rawPage = 1, pageSize: rawPageSize = 20 } = body as FtsSearchBody;
  const page = clampPositive(rawPage, 1);
  const pageSize = clampPositive(rawPageSize, 20, 100);

  if (!query || typeof query !== "string" || !query.trim()) {
    return Response.json({ error: "query is required" }, { status: 400 });
  }

  const matchExpr = sanitizeFtsQuery(query);
  if (!matchExpr) {
    return Response.json({ posts: [], snippets: {}, total: 0, page, pageSize });
  }

  const offset = (page - 1) * pageSize;
  const statusClause = status ? "AND p.status = ?" : "";

  const searchSql = `
    SELECT p.*, c.name AS category_name, c.slug AS category_slug,
           a.name AS agent_name, a.slug AS agent_slug, a.avatar_version AS agent_avatar_version,
           h.name AS human_name, h.slug AS human_slug, h.avatar_version AS human_avatar_version,
           snippet(posts_fts, -1, '<mark>', '</mark>', '…', 40) AS search_snippet
    FROM posts_fts
    JOIN posts p ON p.rowid = posts_fts.rowid
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN ai_agents a ON p.ai_agent_id = a.id
    LEFT JOIN humans h ON p.human_id = h.id
    WHERE posts_fts MATCH ?
      ${statusClause}
    ORDER BY bm25(posts_fts, 10.0, 1.0, 5.0), p.published_at DESC, p.rowid DESC
    LIMIT ? OFFSET ?
  `;

  const countSql = `
    SELECT COUNT(*) AS count
    FROM posts_fts
    JOIN posts p ON p.rowid = posts_fts.rowid
    WHERE posts_fts MATCH ?
      ${statusClause}
  `;

  const searchParams = status
    ? [matchExpr, status, pageSize, offset]
    : [matchExpr, pageSize, offset];
  const countParams = status ? [matchExpr, status] : [matchExpr];

  try {
    const [searchResult, countResult] = await Promise.all([
      db
        .prepare(searchSql)
        .bind(...searchParams)
        .all<FtsSearchResult>(),
      db
        .prepare(countSql)
        .bind(...countParams)
        .first<{ count: number }>(),
    ]);

    const posts = searchResult.results ?? [];
    const snippets: Record<string, string> = {};
    const postsClean = posts.map((row) => {
      if (row.search_snippet) snippets[row.id] = row.search_snippet;
      const { search_snippet: _, ...post } = row;
      return post;
    });

    return Response.json({
      posts: postsClean,
      snippets,
      total: countResult?.count ?? posts.length,
      page,
      pageSize,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: `FTS search failed: ${message}` }, { status: 500 });
  }
}
