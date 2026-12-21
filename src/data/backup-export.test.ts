import { gunzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db, DbQueryResult } from "@/lib/db";
import type { Attachment, Category, Comment, Human, Post, Redirect, Tag } from "@/models/types";
import { BACKUP_SCHEMA_VERSION, type FireflyBackupEnvelope } from "@/models/backup-schema";
import { createMockDb } from "@/data/core/test-utils";
import { _testHelpers, collectBackupData, serializeBackup } from "./backup-export";

const EPOCH = 1774483200;
const ISO = "2026-03-26T00:00:00.000Z";

const samplePost: Post = {
  id: "p1",
  title: "Test Post",
  slug: "test-post",
  content: "# Hello",
  content_html: "<h1>Hello</h1>",
  excerpt: "Hello",
  status: "published",
  category_id: "cat1",
  featured_image: null,
  comment_enabled: 1,
  comment_count: 0,
  view_count: 100,
  reading_time: 3,
  wp_id: null,
  wp_permalink: null,
  reference_url: null,
  reference_title: null,
  reference_description: null,
  reference_image: null,
  podcast_url: null,
  ai_agent_id: "agent-1",
  human_id: "human-1",
  published_at: EPOCH,
  created_at: EPOCH,
  updated_at: EPOCH,
};

const sampleHuman: Human = {
  id: "human-1",
  name: "Author",
  slug: "author",
  description: null,
  email: "a@example.com",
  profile_public: 1,
  avatar_version: "v1",
  created_at: EPOCH,
  updated_at: EPOCH,
};

const sampleCategory: Category = {
  id: "cat1",
  name: "Tech",
  slug: "tech",
  description: null,
  sort_order: 0,
  post_count: 1,
  created_at: EPOCH,
  updated_at: EPOCH,
};

const sampleTag: Tag = {
  id: "tag1",
  name: "js",
  slug: "js",
  post_count: 1,
  created_at: EPOCH,
  updated_at: EPOCH,
};

const sampleComment: Comment = {
  id: "c1",
  post_id: "p1",
  parent_id: null,
  author_name: "U",
  author_email: null,
  author_url: null,
  content: "Hi",
  wp_id: null,
  created_at: EPOCH,
};

const sampleAttachment: Attachment = {
  id: "a1",
  filename: "p.jpg",
  r2_key: "uploads/p.jpg",
  mime_type: "image/jpeg",
  size: 123,
  width: 800,
  height: 600,
  alt_text: null,
  post_id: null,
  wp_id: null,
  created_at: EPOCH,
};

const sampleRedirect: Redirect = {
  id: "r1",
  source_path: "/old",
  target_path: "/new",
  status_code: 301,
  hit_count: 1,
  created_at: EPOCH,
};

const sampleSettings = {
  locale: "zh",
  posts_per_page: 10,
  comments_enabled: 1,
  font_style: "pingfang",
  site_logo_version: null,
  site_name: "Test Blog",
  site_tagline: "",
  site_description: "",
  default_human_id: "human-1",
  author_email: "",
  twitter_handle: "",
  social_links: "[]",
  wechat_name: "",
  wechat_qr_image_url: "",
  wechat_avatar_url: "",
  ai_provider: "anthropic",
  ai_model: "claude",
  ai_base_url: "",
  ai_sdk_type: "",
  ai_auth_type: "",
  updated_at: EPOCH,
};

const mockRes = <T>(results: T[]): DbQueryResult<T> => ({
  results,
  meta: { changes: 0, duration: 1 },
});

describe("backup-export", () => {
  let db: Db;

  beforeEach(() => {
    db = createMockDb();
    vi.mocked(db.batch).mockResolvedValue([
      mockRes([sampleHuman]),
      mockRes([samplePost]),
      mockRes([sampleSettings]),
    ] as never);
    vi.mocked(db.query)
      .mockResolvedValueOnce(mockRes([sampleCategory]))
      .mockResolvedValueOnce(mockRes([sampleTag]))
      .mockResolvedValueOnce(mockRes([{ post_id: "p1", tag_id: "tag1" }]))
      .mockResolvedValueOnce(mockRes([sampleComment]))
      .mockResolvedValueOnce(mockRes([sampleAttachment]))
      .mockResolvedValueOnce(mockRes([sampleRedirect]));
  });

  it("excludes secrets from SITE_SETTINGS_SQL and strips ai_agent_id from exported posts", () => {
    expect(_testHelpers.SITE_SETTINGS_SQL).not.toContain("ai_api_key");
    expect(_testHelpers.SITE_SETTINGS_SQL).not.toContain("backy_");
    expect(_testHelpers.SITE_SETTINGS_SQL).not.toContain("SELECT *");

    const exported = _testHelpers.convertPost(samplePost);
    expect(exported.published_at).toBe(ISO);
    expect(exported.created_at).toBe(ISO);
    expect("ai_agent_id" in exported).toBe(false);
    expect(_testHelpers.convertPost({ ...samplePost, published_at: null }).published_at).toBeNull();
  });

  it("collects all entities with ISO timestamps and falls back to default settings", async () => {
    const env = await collectBackupData(db);
    expect(env.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(env.posts[0].created_at).toBe(ISO);
    expect(env.humans[0].updated_at).toBe(ISO);
    expect(env.categories[0].created_at).toBe(ISO);
    expect(env.tags[0].created_at).toBe(ISO);
    expect(env.comments[0].created_at).toBe(ISO);
    expect(env.attachments[0].created_at).toBe(ISO);
    expect(env.redirects[0].created_at).toBe(ISO);
    expect(env.siteSettings.site_name).toBe("Test Blog");

    vi.mocked(db.batch).mockResolvedValueOnce([mockRes([]), mockRes([]), mockRes([])] as never);
    vi.mocked(db.query).mockResolvedValue(mockRes([]));
    const fallback = await collectBackupData(db);
    expect(fallback.siteSettings.site_name).toBe("My Blog");
  });

  it("serializeBackup returns gzipped JSON matching the returned envelope", async () => {
    const { buffer, envelope } = await serializeBackup(db);
    expect(buffer[0]).toBe(0x1f);
    expect(buffer[1]).toBe(0x8b);
    const parsed = JSON.parse(gunzipSync(buffer).toString("utf-8")) as FireflyBackupEnvelope;
    expect(parsed).toEqual(envelope);
    expect(buffer.length).toBeLessThan(Buffer.byteLength(JSON.stringify(envelope)));
  });
});
