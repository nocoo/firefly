import { getDb } from "@/lib/db";
import { jsonResponse, notFoundResponse, withApi } from "@/lib/api";
import { getR2ClientAdapter } from "@/lib/r2-client";
import { getMediaById } from "@/data/entities/media";
import { MediaService } from "@/services/media-service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req, { params }) => {
    const media = await getMediaById(getDb(), (await params).id);
    return media ? jsonResponse(media) : notFoundResponse("Media");
  },
  { auth: "session", logLabel: "Get media error", fallbackMessage: "Failed to get media" },
);

export const DELETE = withApi<Params>(
  async (_req, { params }) => {
    const { id } = await params;
    const db = getDb();
    if (!(await getMediaById(db, id))) return notFoundResponse("Media");
    const deleted = await MediaService.delete(db, getR2ClientAdapter(), id);
    return deleted ? new Response(null, { status: 204 }) : notFoundResponse("Media");
  },
  { auth: "session", logLabel: "Delete media error", fallbackMessage: "Failed to delete media" },
);
