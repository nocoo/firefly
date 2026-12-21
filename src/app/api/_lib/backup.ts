import { randomBytes } from "node:crypto";
import type { Db } from "@/lib/db";
import { APP_VERSION } from "@/lib/version";
import {
  getBackyEnvironment,
  buildBackyTag,
  type BackyConfig,
  type BackyHistoryResponse,
} from "@/models/backup";
import { serializeBackup } from "@/data/backup-export";

export async function fetchBackyHistory(
  webhookUrl: string,
  apiKey: string,
  timeoutMs = 5_000,
): Promise<BackyHistoryResponse | undefined> {
  try {
    const res = await fetch(webhookUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return (await res.json()) as BackyHistoryResponse;
  } catch {
    // Non-critical
  }
  return undefined;
}

async function readErrorBody(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return text || null;
  }
}

export async function executeBackupPush(db: Db, config: BackyConfig) {
  const start = Date.now();
  const { buffer, envelope } = await serializeBackup(db);

  const rand = randomBytes(3).toString("base64url").slice(0, 4);
  const datetime = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  const tag = buildBackyTag(
    APP_VERSION,
    {
      posts: envelope.posts.length,
      categories: envelope.categories.length,
      tags: envelope.tags.length,
    },
    rand,
    datetime,
  );
  const fileName = `firefly-backup-${datetime}-${rand}.json.gz`;

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buffer)], { type: "application/gzip" }), fileName);
  form.append("environment", getBackyEnvironment());
  form.append("tag", tag);

  const stats = {
    posts: envelope.posts.length,
    categories: envelope.categories.length,
    tags: envelope.tags.length,
    postTags: envelope.postTags.length,
    comments: envelope.comments.length,
    attachments: envelope.attachments.length,
    redirects: envelope.redirects.length,
  };
  const requestMeta = { tag, fileName, fileSizeBytes: buffer.length, backupStats: stats };

  const res = await fetch(config.webhookUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiKey}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  const durationMs = Date.now() - start;

  if (!res.ok) {
    return {
      ok: false as const,
      durationMs,
      status: res.status,
      body: await readErrorBody(res),
      requestMeta,
    };
  }

  await res.json().catch(() => null);
  const history = await fetchBackyHistory(config.webhookUrl, config.apiKey);
  return { ok: true as const, durationMs, tag, fileName, stats, requestMeta, history };
}
