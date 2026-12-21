import type { Db } from "@/lib/db";
import type { Attachment } from "@/models/types";
import { createMedia, deleteMedia, getMediaById } from "@/data/entities/media";

export interface R2Client {
  upload(key: string, data: Uint8Array, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface UploadMediaInput {
  filename: string;
  r2Key: string;
  mimeType: string;
  data: Uint8Array;
  size?: number;
  width?: number;
  height?: number;
  postId?: string;
}

export const MediaService = {
  async upload(db: Db, r2: R2Client, input: UploadMediaInput): Promise<Attachment> {
    await r2.upload(input.r2Key, input.data, input.mimeType);
    const { data: _data, ...meta } = input;
    try {
      return await createMedia(db, meta);
    } catch (err) {
      console.error(
        `[MediaService] DB record creation failed after R2 upload. Orphan R2 key: ${input.r2Key}`,
        err,
      );
      throw err;
    }
  },

  async delete(db: Db, r2: R2Client, id: string): Promise<boolean> {
    const media = await getMediaById(db, id);
    if (!media || !(await deleteMedia(db, id))) return false;
    try {
      await r2.delete(media.r2_key);
    } catch (err) {
      console.error(`[MediaService] R2 delete failed for ${media.r2_key} (best-effort):`, err);
    }
    return true;
  },
};
