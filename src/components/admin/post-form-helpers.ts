import { postPath } from "@/lib/seo";
import type { PostStatus } from "@/models/types";
import type { ReferenceState } from "./post-form-fields";

export type PostFormField = "title" | "slug" | "content";
export type AuthorSelection = { kind: "human"; id: string } | { kind: "agent"; id: string };

export const POST_STATUS_LABELS: Record<PostStatus, string> = {
  draft: "草稿",
  published: "已发布",
  private: "私密",
  archived: "已归档",
};

export function getPreviewUrl(post: {
  status: PostStatus | string;
  slug: string;
  id: string;
  published_at: number | null;
}): string {
  return post.status === "published" && post.published_at
    ? postPath(post.slug, post.published_at)
    : `/preview/${post.id}`;
}

export function inferErrorField(message: string): PostFormField | null {
  const m = message.toLowerCase();
  if (m.includes("slug")) return "slug";
  if (m.includes("title")) return "title";
  if (m.includes("content")) return "content";
  return null;
}

export function datetimeLocalToEpoch(value: string): number | undefined {
  return value ? Math.floor(new Date(value).getTime() / 1000) : undefined;
}

export function epochToDatetimeLocal(epoch: number | null | undefined): string {
  if (!epoch) return "";
  const d = new Date(epoch * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface BuildSubmitBodyArgs {
  isEditing: boolean;
  title: string;
  slug: string;
  content: string;
  excerpt: string;
  status: PostStatus;
  categoryId: string;
  featuredImage: string;
  selectedTags: string[];
  publishedAtLocal: string;
  reference: ReferenceState;
  author: AuthorSelection | null;
}

export function buildSubmitBody(a: BuildSubmitBodyArgs): Record<string, unknown> {
  const publishedAtEpoch = datetimeLocalToEpoch(a.publishedAtLocal);
  const empty = a.isEditing ? null : undefined;
  const refUrl = a.reference.url;
  return {
    title: a.title,
    slug: a.slug,
    content: a.content,
    excerpt: a.excerpt || undefined,
    status: a.status,
    category_id: a.categoryId || undefined,
    featured_image: a.featuredImage || undefined,
    tag_ids: a.selectedTags,
    published_at: a.isEditing ? (publishedAtEpoch ?? null) : publishedAtEpoch,
    human_id: a.author?.kind === "human" ? a.author.id : empty,
    ai_agent_id: a.author?.kind === "agent" ? a.author.id : empty,
    reference_url: refUrl || empty,
    reference_title: refUrl ? a.reference.title || empty : empty,
    reference_description: refUrl ? a.reference.description || empty : empty,
    reference_image: refUrl ? a.reference.image || empty : empty,
  };
}
