import { vi } from "bun:test";
import type { Db } from "@/lib/db";
import type { PostWithAgent } from "@/models/types";

export function createMockDb(): Db {
  return {
    query: vi.fn(),
    firstOrNull: vi.fn(),
    execute: vi.fn(),
    batch: vi.fn(),
    call: vi.fn(),
  };
}

export function createMockPostWithAgent(overrides: Partial<PostWithAgent> = {}): PostWithAgent {
  return {
    id: "post_123",
    title: "Test Post",
    slug: "test-post",
    content: "Test content",
    content_html: "<p>Test content</p>",
    excerpt: "Test excerpt",
    status: "published",
    category_id: "cat_123",
    ai_agent_id: null,
    human_id: null,
    featured_image: null,
    comment_enabled: 0,
    comment_count: 0,
    view_count: 0,
    reading_time: 1,
    wp_id: null,
    wp_permalink: null,
    reference_url: null,
    reference_title: null,
    reference_description: null,
    reference_image: null,
    podcast_url: null,
    published_at: 1700000000,
    created_at: 1700000000,
    updated_at: 1700000000,
    category_name: "Test Category",
    category_slug: "test-category",
    agent_name: null,
    agent_slug: null,
    agent_avatar_version: null,
    human_name: null,
    human_slug: null,
    human_avatar_version: null,
    ...overrides,
  };
}
