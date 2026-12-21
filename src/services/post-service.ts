import type { Db } from "@/lib/db";
import type { PostWithCategory } from "@/models/types";
import {
  type BatchUpdateInput,
  batchUpdatePosts,
  type CreatePostInput,
  createPost,
  deletePost,
  ftsSync,
  getPostById,
  getPostRowid,
  invalidatePostCaches,
  refreshAllCategoryPostCounts,
  refreshAllTagPostCounts,
  refreshCategoryPostCount,
  setPostTags,
  type UpdatePostInput,
  updatePost,
} from "@/data/entities/post";
import { invalidateCategoryCache } from "@/data/entities/category";
import { invalidateTagCache } from "@/data/entities/tag";
import { getDefaultHumanIdUncached } from "@/data/entities/human";
import { validatePodcastEpisodeUrl } from "@/lib/hisfm/podcast-url";

export class PostFieldValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PostFieldValidationError";
  }
}

export function assertValidPodcastUrlInput(podcastUrl: string | null | undefined): void {
  if (podcastUrl === undefined || podcastUrl === null) return;
  const message = validatePodcastEpisodeUrl(podcastUrl);
  if (message) throw new PostFieldValidationError(message);
}

export class PostAttributionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PostAttributionError";
  }
}

async function requireDefaultHumanId(db: Db): Promise<string> {
  const id = await getDefaultHumanIdUncached(db);
  if (!id) throw new PostAttributionError("Default human is not configured");
  return id;
}

export async function resolveCreateAttribution(
  db: Db,
  input: { humanId?: string | undefined; aiAgentId?: string | undefined },
): Promise<{ humanId: string | null; aiAgentId: string | null }> {
  if (input.humanId && input.aiAgentId) {
    throw new PostAttributionError("Cannot set both humanId and aiAgentId");
  }
  if (input.aiAgentId) return { humanId: null, aiAgentId: input.aiAgentId };
  return { humanId: input.humanId || (await requireDefaultHumanId(db)), aiAgentId: null };
}

export async function resolveUpdateAttribution(
  db: Db,
  existing: { human_id: string | null; ai_agent_id: string | null },
  input: { humanId?: string | null | undefined; aiAgentId?: string | null | undefined },
): Promise<{ humanId: string | null; aiAgentId: string | null }> {
  if (input.humanId && input.aiAgentId) {
    throw new PostAttributionError("Cannot set both humanId and aiAgentId");
  }
  let humanId = existing.human_id;
  let aiAgentId = existing.ai_agent_id;

  if (input.aiAgentId) {
    aiAgentId = input.aiAgentId;
    humanId = null;
  } else if (input.humanId) {
    humanId = input.humanId;
    aiAgentId = null;
  } else if (input.aiAgentId === null || input.humanId === null) {
    aiAgentId = null;
    humanId = await requireDefaultHumanId(db);
  }
  if (!humanId && !aiAgentId) humanId = await requireDefaultHumanId(db);
  return { humanId, aiAgentId };
}

export interface CreatePostServiceInput extends CreatePostInput {
  tagIds?: string[] | undefined;
}

export interface UpdatePostServiceInput extends UpdatePostInput {
  tagIds?: string[] | undefined;
}

async function bestEffort(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error(`[PostService] ${label} failed (best-effort):`, err);
  }
}

async function refreshCategoryAndTags(db: Db, categoryId: string | null | undefined) {
  if (categoryId) {
    await bestEffort("refreshCategoryPostCount", () => refreshCategoryPostCount(db, categoryId));
  }
  await bestEffort("refreshAllTagPostCounts", () => refreshAllTagPostCounts(db));
  invalidateCategoryCache();
  invalidateTagCache();
}

export const PostService = {
  async create(db: Db, input: CreatePostServiceInput): Promise<PostWithCategory> {
    const { tagIds, ...postInput } = input;
    assertValidPodcastUrlInput(postInput.podcastUrl);
    const attribution = await resolveCreateAttribution(db, postInput);

    const post = await createPost(db, {
      ...postInput,
      humanId: attribution.humanId ?? undefined,
      aiAgentId: attribution.aiAgentId ?? undefined,
    });

    if (tagIds?.length) await bestEffort("setPostTags", () => setPostTags(db, post.id, tagIds));
    await refreshCategoryAndTags(db, post.category_id);
    await bestEffort("ftsSync:create", () =>
      ftsSync(db, {
        action: "upsert",
        postId: post.id,
        title: postInput.title,
        content: postInput.content,
        excerpt: post.excerpt ?? undefined,
      }),
    );
    invalidatePostCaches();
    return post;
  },

  async update(
    db: Db,
    id: string,
    input: UpdatePostServiceInput,
  ): Promise<PostWithCategory | null> {
    const { tagIds, ...postInput } = input;
    const existing = await getPostById(db, id);
    if (!existing) return null;

    assertValidPodcastUrlInput(postInput.podcastUrl);
    const attribution = await resolveUpdateAttribution(db, existing, postInput);
    const updated = await updatePost(db, id, {
      ...postInput,
      humanId: attribution.humanId,
      aiAgentId: attribution.aiAgentId,
    });

    if (tagIds) {
      await bestEffort("setPostTags", () => setPostTags(db, id, tagIds));
      await bestEffort("refreshAllTagPostCounts", () => refreshAllTagPostCounts(db));
      invalidateTagCache();
    }

    const categoryChanged =
      input.categoryId !== undefined && input.categoryId !== existing.category_id;
    if (categoryChanged) {
      await bestEffort("refreshOldCategory", () =>
        refreshCategoryPostCount(db, existing.category_id),
      );
      await bestEffort("refreshNewCategory", () =>
        refreshCategoryPostCount(db, input.categoryId ?? null),
      );
      invalidateCategoryCache();
    }

    const statusChanged = input.status !== undefined && input.status !== existing.status;
    if (statusChanged) {
      if (!tagIds) {
        await bestEffort("refreshAllTagPostCounts", () => refreshAllTagPostCounts(db));
        invalidateTagCache();
      }
      if (!categoryChanged) {
        await bestEffort("refreshCategoryPostCount", () =>
          refreshCategoryPostCount(db, existing.category_id),
        );
        invalidateCategoryCache();
      }
    }

    if (updated) {
      await bestEffort("ftsSync:update", () =>
        ftsSync(db, {
          action: "upsert",
          postId: id,
          title: updated.title,
          content: updated.content,
          excerpt: updated.excerpt ?? undefined,
        }),
      );
    }
    invalidatePostCaches();
    return updated;
  },

  async delete(db: Db, id: string): Promise<boolean> {
    const existing = await getPostById(db, id);
    const rowid = await getPostRowid(db, id);
    if (!(await deletePost(db, id))) return false;

    await refreshCategoryAndTags(db, existing?.category_id);
    if (rowid != null) {
      await bestEffort("ftsSync:delete", () => ftsSync(db, { action: "delete", rowid }));
    }
    invalidatePostCaches();
    return true;
  },

  async batchUpdate(db: Db, ids: string[], input: BatchUpdateInput): Promise<number> {
    const count = await batchUpdatePosts(db, ids, input);
    await bestEffort("refreshAllCategoryPostCounts", () => refreshAllCategoryPostCounts(db));
    await bestEffort("refreshAllTagPostCounts", () => refreshAllTagPostCounts(db));
    invalidateCategoryCache();
    invalidateTagCache();
    invalidatePostCaches();
    return count;
  },
};
