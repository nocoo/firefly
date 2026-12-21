export type PostStatus = "draft" | "published" | "private" | "archived";
export type DeviceType = "desktop" | "mobile" | "tablet" | "bot";
export type BotCategory = "search" | "ai" | "social" | "monitor" | "other";
export type McpTokenScope = "full" | "author";

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  post_count: number;
  created_at: number;
  updated_at: number;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
  post_count: number;
  created_at: number;
  updated_at: number;
}

export interface Post {
  id: string;
  title: string;
  slug: string;
  content: string;
  content_html: string | null;
  excerpt: string | null;
  status: PostStatus;
  category_id: string | null;
  ai_agent_id: string | null;
  human_id: string | null;
  featured_image: string | null;
  comment_enabled: number;
  comment_count: number;
  view_count: number;
  reading_time: number | null;
  wp_id: number | null;
  wp_permalink: string | null;
  reference_url: string | null;
  reference_title: string | null;
  reference_description: string | null;
  reference_image: string | null;
  podcast_url: string | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface PostTag {
  post_id: string;
  tag_id: string;
}

export interface Comment {
  id: string;
  post_id: string;
  parent_id: string | null;
  author_name: string;
  author_email: string | null;
  author_url: string | null;
  content: string;
  wp_id: number | null;
  created_at: number;
}

export interface Attachment {
  id: string;
  filename: string;
  r2_key: string;
  mime_type: string;
  size: number | null;
  width: number | null;
  height: number | null;
  alt_text: string | null;
  post_id: string | null;
  wp_id: number | null;
  created_at: number;
}

export interface Redirect {
  id: string;
  source_path: string;
  target_path: string;
  status_code: number;
  hit_count: number;
  created_at: number;
}

export interface PostWithCategory extends Post {
  category_name: string | null;
  category_slug: string | null;
}

export interface PostWithAgent extends PostWithCategory {
  agent_name: string | null;
  agent_slug: string | null;
  agent_avatar_version: string | null;
  human_name: string | null;
  human_slug: string | null;
  human_avatar_version: string | null;
}

export interface Human {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  email: string | null;
  profile_public: number;
  avatar_version: string | null;
  created_at: number;
  updated_at: number;
}

export interface HumanWithMeta extends Human {
  post_count: number;
  is_default: number;
}

export interface CommentTree extends Comment {
  children: CommentTree[];
}

export interface AiAgent {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category_id: string;
  avatar_version: string | null;
  created_at: number;
  updated_at: number;
}

export interface AiAgentWithCategory extends AiAgent {
  category_name: string;
  category_slug: string;
  post_count: number;
}

export interface McpClient {
  id: string;
  client_id: string;
  client_name: string;
  client_secret: string | null;
  redirect_uris: string;
  grant_types: string;
  created_at: number;
}

export interface McpAuthCode {
  state: string;
  code: string | null;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  user_email: string | null;
  scope: string;
  expires_at: number;
  consumed: number;
  created_at: number;
}

export interface McpToken {
  id: string;
  access_token_hash: string;
  access_token_preview: string;
  refresh_token_hash: string | null;
  client_id: string;
  user_email: string;
  scope: McpTokenScope;
  client_name: string | null;
  last_used_at: number | null;
  revoked: number;
  revoked_at: number | null;
  created_at: number;
}
