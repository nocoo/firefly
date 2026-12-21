import type { NextRequest } from "next/server";
import sharp from "sharp";
import { type Db, getDb } from "@/lib/db";
import { jsonResponse, errorResponse, notFoundResponse, withApi } from "@/lib/api";
import { validateUpload } from "@/lib/r2";
import { uploadBufferToR2 } from "@/lib/r2-client";

const VALIDATION_PATTERNS = [
  "File too large",
  "Unsupported file type",
  "Image must be",
  "MIME type mismatch",
];

export const buildAvatarUrlMap = <Size extends number>(
  sizes: readonly Size[],
  getUrl: (size: Size) => string | null,
) =>
  Object.fromEntries(
    sizes.flatMap((size) => {
      const url = getUrl(size);
      return url ? [[size, url]] : [];
    }),
  ) as Record<Size, string>;

export interface SquareImageConfig<Entity, Size extends number, Params = unknown> {
  auth?: "session";
  logLabel: string;
  sizes: readonly Size[];
  minSize?: number;
  format: "jpeg" | "png";
  emptyDeleteMessage: string;
  loadEntity?: (db: Db, params: Params) => Promise<Entity | null>;
  notFoundName?: string;
  hasVersion: (db: Db, entity: Entity) => boolean | Promise<boolean>;
  getR2Key: (entity: Entity, version: string, size: Size) => string;
  saveVersion: (db: Db, entity: Entity, version: string | null) => Promise<unknown>;
  buildPostResponse: (
    entity: Entity,
    version: string,
    uploads: { size: Size; url: string }[],
  ) => Record<string, unknown>;
}

export function createSquareImageHandlers<
  Entity = undefined,
  Size extends number = number,
  Params = unknown,
>(cfg: SquareImageConfig<Entity, Size, Params>) {
  const mimeType = cfg.format === "jpeg" ? "image/jpeg" : "image/png";
  const authOpt = cfg.auth ? { auth: cfg.auth } : {};

  async function resolveEntity(db: Db, params: Promise<Params>) {
    if (!cfg.loadEntity) return { ok: true as const, entity: undefined as Entity };
    const found = await cfg.loadEntity(db, await params);
    return found
      ? { ok: true as const, entity: found }
      : { ok: false as const, res: notFoundResponse(cfg.notFoundName) };
  }

  return {
    POST: withApi<Params>(
      async (request: NextRequest, { params }) => {
        const db = getDb();
        const target = await resolveEntity(db, params);
        if (!target.ok) return target.res;

        const file = (await request.formData()).get("file");
        if (!file || !(file instanceof File)) return errorResponse("No file provided", 400);

        const buffer = new Uint8Array(await file.arrayBuffer());
        const validationError = validateUpload(buffer, file.type);
        if (validationError) return errorResponse(validationError, 400);

        const { width, height } = await sharp(buffer).metadata();
        if (!width || !height || width !== height) {
          return errorResponse(`Image must be square: got ${width ?? 0}x${height ?? 0}`, 400);
        }
        if (cfg.minSize && width < cfg.minSize) {
          return errorResponse(
            `Image must be at least ${cfg.minSize}x${cfg.minSize} pixels: got ${width}x${height}`,
            400,
          );
        }

        const version = crypto.randomUUID().slice(0, 8);
        const uploads = await Promise.all(
          cfg.sizes.map(async (size) => {
            const pipe = sharp(buffer).resize(size, size, { fit: "cover" });
            const out =
              cfg.format === "jpeg"
                ? await pipe.jpeg({ quality: 85 }).toBuffer()
                : await pipe.png().toBuffer();
            const result = await uploadBufferToR2(
              cfg.getR2Key(target.entity, version, size),
              new Uint8Array(out),
              mimeType,
            );
            return { size, url: result.url };
          }),
        );

        await cfg.saveVersion(db, target.entity, version);
        return jsonResponse(cfg.buildPostResponse(target.entity, version, uploads), 201);
      },
      {
        ...authOpt,
        logLabel: `${cfg.logLabel} upload error`,
        onError: (err) => {
          const msg = err instanceof Error ? err.message : `${cfg.logLabel} upload failed`;
          return VALIDATION_PATTERNS.some((p) => msg.includes(p)) ? errorResponse(msg, 400) : null;
        },
      },
    ),
    DELETE: withApi<Params>(
      async (_request, { params }) => {
        const db = getDb();
        const target = await resolveEntity(db, params);
        if (!target.ok) return target.res;
        if (!(await cfg.hasVersion(db, target.entity)))
          return errorResponse(cfg.emptyDeleteMessage, 404);
        await cfg.saveVersion(db, target.entity, null);
        return jsonResponse({ removed: true });
      },
      { ...authOpt, logLabel: `${cfg.logLabel} delete error` },
    ),
  };
}
