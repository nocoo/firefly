import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { verifyBackyPullKey, getBackyConfig } from "@/data/backup";
import { executeBackupPush } from "@/app/api/_lib/backup";

export async function HEAD(request: Request) {
  const key = request.headers.get("x-webhook-key");
  if (!key || !(await verifyBackyPullKey(getDb(), key))) return new Response(null, { status: 401 });
  return new Response(null, { status: 200 });
}

export const POST = withApi(
  async (request) => {
    const key = request.headers.get("x-webhook-key");
    if (!key) return jsonResponse({ error: "Missing X-Webhook-Key header" }, 401);

    const db = getDb();
    if (!(await verifyBackyPullKey(db, key))) {
      return jsonResponse({ error: "Invalid webhook credentials" }, 401);
    }

    const config = await getBackyConfig(db);
    if (!config) return errorResponse("Backy push config not configured", 422);

    const result = await executeBackupPush(db, config);
    if (!result.ok) {
      return jsonResponse(
        {
          error: "Backup push failed",
          durationMs: result.durationMs,
          status: result.status,
          body: result.body,
        },
        502,
      );
    }

    return jsonResponse({
      ok: true,
      message: `Backup pushed successfully (${result.durationMs}ms)`,
      durationMs: result.durationMs,
      tag: result.tag,
      fileName: result.fileName,
      stats: result.stats,
      history: result.history,
    });
  },
  { logLabel: "Backup pull error", fallbackMessage: "Internal server error" },
);
