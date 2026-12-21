import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import type { BackyPushDetail } from "@/models/backup";
import { getBackyConfig } from "@/data/backup";
import { executeBackupPush } from "@/app/api/_lib/backup";

export const POST = withApi(
  async () => {
    const db = getDb();
    const config = await getBackyConfig(db);
    if (!config) return errorResponse("Backup not configured", 422);

    const result = await executeBackupPush(db, config);
    if (!result.ok) {
      const detail: BackyPushDetail = {
        ok: false,
        message: `Push failed (${result.status})`,
        durationMs: result.durationMs,
        request: result.requestMeta,
        response: { status: result.status, body: result.body },
      };
      return jsonResponse(detail, result.status >= 500 ? 502 : result.status);
    }

    const detail: BackyPushDetail = {
      ok: true,
      message: `Push succeeded (${result.durationMs}ms)`,
      durationMs: result.durationMs,
      request: result.requestMeta,
      history: result.history,
    };
    return jsonResponse(detail);
  },
  { logLabel: "Backup push API error", fallbackMessage: "Internal server error" },
);
