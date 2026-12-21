import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { getR2PublicUrl, getR2ClientAdapter } from "@/lib/r2-client";
import { generateFireflyR2Key, validateUpload } from "@/lib/r2";
import { listMedia } from "@/data/entities/media";
import { MediaService } from "@/services/media-service";

const UPLOAD_ERRS = [
  "File too large",
  "Unsupported file type",
  "MIME type mismatch",
  "does not match any supported image format",
];

export const GET = withApi(
  async (request) => {
    const sp = request.nextUrl.searchParams;
    const page = parseInt(sp.get("page") ?? "1", 10) || 1;
    const pageSize = parseInt(sp.get("page_size") ?? "120", 10) || 120;
    const year = parseInt(sp.get("year") ?? "", 10) || undefined;
    const month = parseInt(sp.get("month") ?? "", 10) || undefined;
    const postId = sp.get("post_id") || undefined;
    const search = sp.get("search") || undefined;
    const mimeType = sp.get("mime_type") || undefined;
    const sortBy = (sp.get("sort_by") as "created_at" | "size" | "filename") || undefined;
    const sortOrder = (sp.get("sort_order") as "asc" | "desc") || undefined;

    const result = await listMedia(getDb(), {
      page,
      pageSize,
      ...(postId && { postId }),
      ...(search && { search }),
      ...(mimeType && { mimeType }),
      ...(year && { year }),
      ...(month && { month }),
      ...(sortBy && { sortBy }),
      ...(sortOrder && { sortOrder }),
    });
    const base = getR2PublicUrl();
    return jsonResponse({
      media: result.media.map((m) => ({ ...m, url: `${base}/${m.r2_key}` })),
      total: result.total,
      page,
      pageSize,
    });
  },
  { logLabel: "List media error", fallbackMessage: "Failed to list media" },
);

export const POST = withApi(
  async (request) => {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) return errorResponse("No file provided", 400);

    const data = new Uint8Array(await file.arrayBuffer());
    const validationError = validateUpload(data, file.type);
    if (validationError) return errorResponse(validationError, 400);

    const postId = (formData.get("post_id") as string) ?? undefined;
    const media = await MediaService.upload(getDb(), getR2ClientAdapter(), {
      filename: file.name,
      r2Key: generateFireflyR2Key(file.name),
      mimeType: file.type,
      data,
      size: data.length,
      ...(postId && { postId }),
    });
    return jsonResponse({ ...media, url: `${getR2PublicUrl()}/${media.r2_key}` }, 201);
  },
  {
    logLabel: "Media upload error",
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Upload failed";
      return UPLOAD_ERRS.some((p) => msg.includes(p)) ? errorResponse(msg, 400) : null;
    },
  },
);
