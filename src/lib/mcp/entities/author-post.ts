import { z } from "zod";
import type { Post } from "@/models/types";
import type { Db } from "@/lib/db";
import { getPostById, getPostBySlug } from "@/data/entities/post";
import { getAiAgentById } from "@/data/entities/ai-agent";
import { PostService } from "@/services/post-service";
import { renameKeys, type EntityConfig } from "../framework";
import {
  listPostsPaged,
  POST_CREATE_BASE,
  POST_LIST_BASE,
  POST_PROJECTION,
  POST_UPDATE_BASE,
  postAfterGet,
} from "./post";

async function requireAuthor(db: Db, authorId: unknown) {
  if (!authorId || typeof authorId !== "string") {
    throw new Error("author_id is required for all operations");
  }
  const author = await getAiAgentById(db, authorId);
  if (!author) throw new Error(`Author not found: ${authorId}`);
  return author;
}

async function requireOwnedPost(
  lookup: () => Promise<Post | null>,
  authorId: string,
  strict = false,
): Promise<Post | null> {
  const post = await lookup();
  if (post?.ai_agent_id === authorId) return post;
  if (strict) throw new Error("Post not found or access denied");
  return null;
}

const authorIdField = { author_id: z.string().describe("Your author ID (required)") };
const AUTHOR_CREATE_KEYS = { tag_ids: "tagIds", featured_image: "featuredImage" };
const AUTHOR_UPDATE_KEYS = { ...AUTHOR_CREATE_KEYS, new_slug: "slug" };

export const authorPostEntity: EntityConfig<Post> = {
  name: "post",
  display: "Post",
  dataLayer: {
    list: async (db, opts) => {
      const author = await requireAuthor(
        db,
        (opts as Record<string, unknown> | undefined)?.author_id,
      );
      return listPostsPaged(db, opts, author.id);
    },
    getById: async (db, id, args) => {
      const author = await requireAuthor(
        db,
        (args as Record<string, unknown> | undefined)?.author_id,
      );
      return requireOwnedPost(() => getPostById(db, id), author.id);
    },
    getBySlug: async (db, slug, args) => {
      const author = await requireAuthor(
        db,
        (args as Record<string, unknown> | undefined)?.author_id,
      );
      return requireOwnedPost(() => getPostBySlug(db, slug), author.id);
    },
    create: async (db, input: Record<string, unknown>) => {
      const author = await requireAuthor(db, input.author_id);
      return PostService.create(db, {
        ...input,
        categoryId: author.category_id,
        status: "private",
        aiAgentId: author.id,
      } as Parameters<typeof PostService.create>[1]);
    },
    update: async (db, id, input: Record<string, unknown>) => {
      const author = await requireAuthor(db, input.author_id);
      const { status: _s, categoryId, aiAgentId, author_id: _a, ...rest } = input;
      if (aiAgentId && aiAgentId !== author.id) {
        throw new Error("Access denied: Cannot reassign post to different author");
      }
      if (categoryId && categoryId !== author.category_id) {
        throw new Error("Access denied: Cannot move post to different category");
      }
      await requireOwnedPost(() => getPostById(db, id), author.id, true);
      return PostService.update(db, id, rest as Parameters<typeof PostService.update>[2]);
    },
    delete: async (db, id, args) => {
      const author = await requireAuthor(
        db,
        (args as Record<string, unknown> | undefined)?.author_id,
      );
      await requireOwnedPost(() => getPostById(db, id), author.id, true);
      return PostService.delete(db, id);
    },
  },
  schemas: {
    list: { ...authorIdField, ...POST_LIST_BASE },
    get: { ...authorIdField },
    create: { ...authorIdField, ...POST_CREATE_BASE },
    update: { ...authorIdField, ...POST_UPDATE_BASE },
    delete: { ...authorIdField },
  },
  hooks: {
    afterGet: postAfterGet,
    mapCreateInput: (args) => renameKeys(args, AUTHOR_CREATE_KEYS),
    mapUpdateInput: (args) => renameKeys(args, AUTHOR_UPDATE_KEYS),
  },
  projection: POST_PROJECTION,
  extraTools: [],
  descriptions: {
    list: "List posts created by the specified author. Requires author_id.",
    get: "Get a single post by id or slug. Requires author_id to verify authorship.",
    create:
      "Create a new post as the specified author. Status is set to private, category is the author's assigned category. Requires author_id.",
    update: "Update a post. Requires author_id to verify authorship. Cannot change status.",
    delete: "Delete a post. Requires author_id to verify authorship.",
  },
};
