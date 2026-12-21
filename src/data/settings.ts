import type { Db } from "@/lib/db";
import type { WechatSettings } from "@/models/wechat";
import { createCache } from "@/lib/cache";
import { buildSetClauses } from "@/data/core/sql";
import { invalidatePublicContent } from "@/data/core/public-cache";

export type FontStyle = "pingfang" | "classic" | "serif" | "sans";
const FONT_STYLES: FontStyle[] = ["pingfang", "classic", "serif", "sans"];

export interface SocialLink {
  name: string;
  url: string;
  brand: string;
}

interface SiteSettingsRow {
  id: number;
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
  updated_at: number;
}

export interface SiteSettings extends WechatSettings {
  postsPerPage: number;
  commentsEnabled: boolean;
  fontStyle: FontStyle;
  siteLogoVersion: string | null;
  siteName: string;
  siteTagline: string;
  siteDescription: string;
  defaultHumanId: string | null;
  authorEmail: string;
  twitterHandle: string;
  socialLinks: SocialLink[];
  updatedAt: number;
}

export interface UpdateSiteSettingsInput extends Partial<WechatSettings> {
  postsPerPage?: number;
  commentsEnabled?: boolean;
  fontStyle?: FontStyle;
  siteName?: string;
  siteTagline?: string;
  siteDescription?: string;
  authorEmail?: string;
  twitterHandle?: string;
  socialLinks?: SocialLink[];
}

const DEFAULTS: SiteSettings = {
  postsPerPage: 10,
  commentsEnabled: false,
  fontStyle: "pingfang",
  siteLogoVersion: null,
  siteName: "My Blog",
  siteTagline: "",
  siteDescription: "",
  defaultHumanId: null,
  authorEmail: "",
  twitterHandle: "",
  socialLinks: [],
  wechatName: "",
  wechatQrImageUrl: "",
  wechatAvatarUrl: "",
  updatedAt: 0,
};

const SETTINGS_FIELDS: Record<string, string> = {
  postsPerPage: "posts_per_page",
  commentsEnabled: "comments_enabled",
  fontStyle: "font_style",
  siteName: "site_name",
  siteTagline: "site_tagline",
  siteDescription: "site_description",
  authorEmail: "author_email",
  twitterHandle: "twitter_handle",
  socialLinks: "social_links",
  wechatName: "wechat_name",
  wechatQrImageUrl: "wechat_qr_image_url",
  wechatAvatarUrl: "wechat_avatar_url",
};

const STRING_LIMITS: Record<string, number> = {
  siteName: 255,
  siteTagline: 500,
  siteDescription: 1000,
  authorEmail: 255,
  twitterHandle: 50,
};

const settingsCache = createCache<SiteSettings>(5 * 60 * 1000);

function parseSocialLinks(raw: string): SocialLink[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SocialLink =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SocialLink).name === "string" &&
        typeof (item as SocialLink).url === "string" &&
        typeof (item as SocialLink).brand === "string",
    );
  } catch {
    return [];
  }
}

function parseRow(row: SiteSettingsRow): SiteSettings {
  return {
    postsPerPage: row.posts_per_page > 0 ? row.posts_per_page : 10,
    commentsEnabled: row.comments_enabled === 1,
    fontStyle: FONT_STYLES.includes(row.font_style as FontStyle)
      ? (row.font_style as FontStyle)
      : "pingfang",
    siteLogoVersion: row.site_logo_version ?? null,
    siteName: row.site_name || "My Blog",
    siteTagline: row.site_tagline ?? "",
    siteDescription: row.site_description ?? "",
    defaultHumanId: row.default_human_id ?? null,
    authorEmail: row.author_email ?? "",
    twitterHandle: row.twitter_handle ?? "",
    socialLinks: parseSocialLinks(row.social_links),
    wechatName: row.wechat_name,
    wechatQrImageUrl: row.wechat_qr_image_url,
    wechatAvatarUrl: row.wechat_avatar_url,
    updatedAt: row.updated_at,
  };
}

export async function getSiteSettings(db: Db, useCache = true): Promise<SiteSettings> {
  if (useCache) {
    const hit = settingsCache.get();
    if (hit) return hit;
  }
  const row = await db.firstOrNull<SiteSettingsRow>("SELECT * FROM site_settings WHERE id = 1");
  const parsed = row ? parseRow(row) : { ...DEFAULTS };
  if (useCache) settingsCache.set(parsed);
  return parsed;
}

export function invalidateSettingsCache(): void {
  settingsCache.invalidate();
  invalidatePublicContent();
}

function normalizeSettingsInput(input: UpdateSiteSettingsInput): Record<string, unknown> {
  const out: Record<string, unknown> = { ...input };
  if (input.postsPerPage !== undefined) {
    out.postsPerPage = Math.max(1, Math.min(100, input.postsPerPage));
  }
  if (input.commentsEnabled !== undefined) out.commentsEnabled = input.commentsEnabled ? 1 : 0;
  if (input.socialLinks !== undefined) out.socialLinks = JSON.stringify(input.socialLinks);
  for (const [key, max] of Object.entries(STRING_LIMITS)) {
    const val = out[key];
    if (typeof val === "string") out[key] = val.slice(0, max);
  }
  return out;
}

export async function updateSiteSettings(
  db: Db,
  input: UpdateSiteSettingsInput,
): Promise<SiteSettings> {
  const { setClauses, params } = buildSetClauses(normalizeSettingsInput(input), SETTINGS_FIELDS);
  if (setClauses.length === 0) return getSiteSettings(db);
  setClauses.push("updated_at = unixepoch()");
  await db.execute(`UPDATE site_settings SET ${setClauses.join(", ")} WHERE id = 1`, params);
  invalidateSettingsCache();
  return getSiteSettings(db);
}

export async function updateSiteLogoVersion(db: Db, version: string | null): Promise<SiteSettings> {
  await db.execute(
    "UPDATE site_settings SET site_logo_version = ?, updated_at = unixepoch() WHERE id = 1",
    [version],
  );
  invalidateSettingsCache();
  return getSiteSettings(db);
}

export async function updateDefaultHumanId(db: Db, humanId: string): Promise<SiteSettings> {
  const human = await db.firstOrNull<{ id: string }>("SELECT id FROM humans WHERE id = ?", [
    humanId,
  ]);
  if (!human) throw new Error("Default human not found");
  await db.execute(
    "UPDATE site_settings SET default_human_id = ?, updated_at = unixepoch() WHERE id = 1",
    [humanId],
  );
  invalidateSettingsCache();
  return getSiteSettings(db);
}

export const _testHelpers = { parseRow, parseSocialLinks, DEFAULTS };
