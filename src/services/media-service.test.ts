import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import type { Attachment } from "@/models/types";
import { MediaService, type R2Client } from "./media-service";

vi.mock("@/data/entities/media", () => ({
  createMedia: vi.fn(),
  deleteMedia: vi.fn(),
  getMediaById: vi.fn(),
}));
import { createMedia, deleteMedia, getMediaById } from "@/data/entities/media";

const sample: Attachment = {
  id: "att-1",
  filename: "photo.jpg",
  r2_key: "uploads/2026/03/photo.jpg",
  mime_type: "image/jpeg",
  size: 12345,
  width: 800,
  height: 600,
  alt_text: null,
  post_id: null,
  wp_id: null,
  created_at: 1700000000,
};

describe("MediaService", () => {
  let db: Db;
  let r2: R2Client;
  const baseInput = {
    filename: "photo.jpg",
    r2Key: "uploads/photo.jpg",
    mimeType: "image/jpeg",
    data: new Uint8Array([1]),
  };

  beforeEach(() => {
    db = createMockDb();
    r2 = {
      upload: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    vi.clearAllMocks();
  });

  it("uploads to R2 and forwards metadata to createMedia", async () => {
    vi.mocked(createMedia).mockResolvedValue(sample);
    const res = await MediaService.upload(db, r2, {
      ...baseInput,
      size: 12345,
      width: 1920,
      height: 1080,
      postId: "post-1",
    });
    expect(r2.upload).toHaveBeenCalledWith(
      "uploads/photo.jpg",
      expect.any(Uint8Array),
      "image/jpeg",
    );
    expect(createMedia).toHaveBeenCalledWith(db, {
      filename: "photo.jpg",
      r2Key: "uploads/photo.jpg",
      mimeType: "image/jpeg",
      size: 12345,
      width: 1920,
      height: 1080,
      postId: "post-1",
    });
    expect(res.filename).toBe("photo.jpg");
  });

  it("throws on R2 failure and logs orphan key on DB failure", async () => {
    vi.mocked(r2.upload).mockRejectedValueOnce(new Error("R2 timeout"));
    await expect(MediaService.upload(db, r2, baseInput)).rejects.toThrow("R2 timeout");
    expect(createMedia).not.toHaveBeenCalled();

    vi.mocked(createMedia).mockRejectedValueOnce(new Error("DB error"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(MediaService.upload(db, r2, baseInput)).rejects.toThrow("DB error");
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining("Orphan R2 key: uploads/photo.jpg"),
      expect.any(Error),
    );
    spy.mockRestore();
  });

  it("deletes DB record then best-effort R2 delete, returning false when missing/failed", async () => {
    vi.mocked(getMediaById).mockResolvedValueOnce(null);
    expect(await MediaService.delete(db, r2, "nope")).toBe(false);

    vi.mocked(getMediaById).mockResolvedValueOnce(sample);
    vi.mocked(deleteMedia).mockResolvedValueOnce(false);
    expect(await MediaService.delete(db, r2, "att-1")).toBe(false);
    expect(r2.delete).not.toHaveBeenCalled();

    vi.mocked(getMediaById).mockResolvedValueOnce(sample);
    vi.mocked(deleteMedia).mockResolvedValueOnce(true);
    expect(await MediaService.delete(db, r2, "att-1")).toBe(true);
    expect(r2.delete).toHaveBeenCalledWith("uploads/2026/03/photo.jpg");

    vi.mocked(getMediaById).mockResolvedValueOnce(sample);
    vi.mocked(deleteMedia).mockResolvedValueOnce(true);
    vi.mocked(r2.delete).mockRejectedValueOnce(new Error("R2 error"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await MediaService.delete(db, r2, "att-1")).toBe(true);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
