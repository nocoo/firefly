import type { Attachment, Category, Comment, Human, Post, PostTag, Redirect, Tag } from "./types";

export const BACKUP_SCHEMA_VERSION = 2;

export function epochToIso(epoch: number): string {
  return new Date(epoch * 1000).toISOString();
}

export function nullableEpochToIso(epoch: number | null): string | null {
  return epoch === null ? null : new Date(epoch * 1000).toISOString();
}

export type WithIsoTimestamps<
  T,
  RequiredKeys extends keyof T = never,
  NullableKeys extends keyof T = never,
> = Omit<T, RequiredKeys | NullableKeys> & {
  [K in RequiredKeys]: string;
} & {
  [K in NullableKeys]: string | null;
};

export type ExportedPost = WithIsoTimestamps<
  Omit<Post, "ai_agent_id">,
  "created_at" | "updated_at",
  "published_at"
>;
export type ExportedCategory = WithIsoTimestamps<Category, "created_at" | "updated_at">;
export type ExportedTag = WithIsoTimestamps<Tag, "created_at" | "updated_at">;
export type ExportedPostTag = PostTag;
export type ExportedComment = WithIsoTimestamps<Comment, "created_at">;
export type ExportedAttachment = WithIsoTimestamps<Attachment, "created_at">;
export type ExportedRedirect = WithIsoTimestamps<Redirect, "created_at">;
export type ExportedHuman = WithIsoTimestamps<Human, "created_at" | "updated_at">;

export interface ExportedSiteSettings {
  locale: string;
  posts_per_page: number;
  comments_enabled: number;
  font_style: string;
  site_logo_version: string | null;
  site_name: string;
  site_tagline: string;
  site_description: string;
  default_human_id: string | null;
  author_email: string;
  twitter_handle: string;
  social_links: string;
  wechat_name: string;
  wechat_qr_image_url: string;
  wechat_avatar_url: string;
  ai_provider: string;
  ai_model: string;
  ai_base_url: string;
  ai_sdk_type: string;
  ai_auth_type: string;
  updated_at: string;
}

export interface FireflyBackupEnvelope {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  appVersion: string;
  posts: ExportedPost[];
  humans: ExportedHuman[];
  categories: ExportedCategory[];
  tags: ExportedTag[];
  postTags: ExportedPostTag[];
  comments: ExportedComment[];
  attachments: ExportedAttachment[];
  redirects: ExportedRedirect[];
  siteSettings: ExportedSiteSettings;
}
