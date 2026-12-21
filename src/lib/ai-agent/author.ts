import "server-only";
import type { PostWithAgent } from "@/models/types";
import { getAgentAvatarUrl, getHumanAvatarUrl } from "../r2-assets";

export interface PostAuthor {
  type: "human" | "agent";
  id: string;
  name: string;
  slug: string;
  avatarUrl: string | null;
}

export function getPostAuthor(post: PostWithAgent): PostAuthor {
  if (post.ai_agent_id && post.agent_name) {
    return {
      type: "agent",
      id: post.ai_agent_id,
      name: post.agent_name,
      slug: post.agent_slug ?? "",
      avatarUrl: getAgentAvatarUrl(post.ai_agent_id, post.agent_avatar_version, 128),
    };
  }
  return {
    type: "human",
    id: post.human_id ?? "",
    name: post.human_name ?? "",
    slug: post.human_slug ?? "",
    avatarUrl: post.human_id
      ? getHumanAvatarUrl(post.human_id, post.human_avatar_version, 80)
      : null,
  };
}

export function getPostAuthorForMeta(
  post: PostWithAgent,
  siteUrl: string,
): { name: string; url: string } {
  return { name: getPostAuthor(post).name, url: siteUrl };
}
