import { gzipSync } from "node:zlib";
import type { Db } from "@/lib/db";
import type {
  Attachment,
  Category,
  Comment,
  Human,
  Post,
  PostTag,
  Redirect,
  Tag,
} from "@/models/types";
import {
  BACKUP_SCHEMA_VERSION,
  epochToIso,
  nullableEpochToIso,
  type ExportedPost,
  type ExportedSiteSettings,
  type FireflyBackupEnvelope,
  type WithIsoTimestamps,
} from "@/models/backup-schema";
import { APP_VERSION } from "@/lib/version";

interface BackupSiteSettingsRow extends Omit<ExportedSiteSettings, "updated_at"> {
  updated_at: number;
}

// Explicit whitelist: excludes id, ai_api_key, backy_webhook_url, backy_api_key, backy_pull_key.
const SITE_SETTINGS_SQL =
  "SELECT locale, posts_per_page, comments_enabled, font_style, " +
  "site_logo_version, site_name, site_tagline, site_description, " +
  "default_human_id, author_email, twitter_handle, social_links, " +
  "wechat_name, wechat_qr_image_url, wechat_avatar_url, " +
  "ai_provider, ai_model, ai_base_url, ai_sdk_type, ai_auth_type, updated_at " +
  "FROM site_settings WHERE id = 1";

const DEFAULT_SETTINGS: ExportedSiteSettings = {
  locale: "zh",
  posts_per_page: 10,
  comments_enabled: 0,
  font_style: "pingfang",
  site_logo_version: null,
  site_name: "My Blog",
  site_tagline: "",
  site_description: "",
  default_human_id: null,
  author_email: "",
  twitter_handle: "",
  social_links: "[]",
  wechat_name: "",
  wechat_qr_image_url: "",
  wechat_avatar_url: "",
  ai_provider: "",
  ai_model: "",
  ai_base_url: "",
  ai_sdk_type: "",
  ai_auth_type: "",
  updated_at: new Date(0).toISOString(),
};

function withIsoTimestamps<T extends object, K extends keyof T>(
  row: T,
  required: readonly K[],
): WithIsoTimestamps<T, K>;
function withIsoTimestamps<T extends object, K extends keyof T, N extends keyof T>(
  row: T,
  required: readonly K[],
  nullable: readonly N[],
): WithIsoTimestamps<T, K, N>;
function withIsoTimestamps<T extends object, K extends keyof T, N extends keyof T = never>(
  row: T,
  required: readonly K[],
  nullable?: readonly N[],
): WithIsoTimestamps<T, K, N> {
  const out: Record<string, unknown> = { ...(row as Record<string, unknown>) };
  for (const k of required) out[k as string] = epochToIso(row[k] as number);
  if (nullable) {
    for (const k of nullable) out[k as string] = nullableEpochToIso(row[k] as number | null);
  }
  return out as WithIsoTimestamps<T, K, N>;
}

function convertPost(p: Post): ExportedPost {
  const { ai_agent_id: _, ...rest } = p;
  return withIsoTimestamps(rest, ["created_at", "updated_at"], ["published_at"]);
}

export async function collectBackupData(db: Db): Promise<FireflyBackupEnvelope> {
  const [core, categories, tags, postTags, comments, attachments, redirects] = await Promise.all([
    db.batch([
      { sql: "SELECT * FROM humans ORDER BY id" },
      { sql: "SELECT * FROM posts ORDER BY id" },
      { sql: SITE_SETTINGS_SQL },
    ]),
    db.query<Category>("SELECT * FROM categories ORDER BY id"),
    db.query<Tag>("SELECT * FROM tags ORDER BY id"),
    db.query<PostTag>("SELECT * FROM post_tags ORDER BY post_id, tag_id"),
    db.query<Comment>("SELECT * FROM comments ORDER BY id"),
    db.query<Attachment>("SELECT * FROM attachments ORDER BY id"),
    db.query<Redirect>("SELECT * FROM redirects ORDER BY id"),
  ]);

  const humans = core[0].results as unknown as Human[];
  const posts = core[1].results as unknown as Post[];
  const settings = (core[2].results[0] as unknown as BackupSiteSettingsRow | undefined) ?? null;

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    posts: posts.map(convertPost),
    humans: humans.map((h) => withIsoTimestamps(h, ["created_at", "updated_at"])),
    categories: categories.results.map((c) => withIsoTimestamps(c, ["created_at", "updated_at"])),
    tags: tags.results.map((t) => withIsoTimestamps(t, ["created_at", "updated_at"])),
    postTags: postTags.results,
    comments: comments.results.map((c) => withIsoTimestamps(c, ["created_at"])),
    attachments: attachments.results.map((a) => withIsoTimestamps(a, ["created_at"])),
    redirects: redirects.results.map((r) => withIsoTimestamps(r, ["created_at"])),
    siteSettings: settings ? withIsoTimestamps(settings, ["updated_at"]) : DEFAULT_SETTINGS,
  };
}

export interface SerializedBackup {
  buffer: Buffer;
  envelope: FireflyBackupEnvelope;
}

export async function serializeBackup(db: Db): Promise<SerializedBackup> {
  const envelope = await collectBackupData(db);
  return { buffer: Buffer.from(gzipSync(Buffer.from(JSON.stringify(envelope)))), envelope };
}

export const _testHelpers = { withIsoTimestamps, convertPost, SITE_SETTINGS_SQL };
