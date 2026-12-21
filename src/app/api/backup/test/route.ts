import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { getBackyConfig } from "@/data/backup";

export const POST = withApi(
  async () => {
    const config = await getBackyConfig(getDb());
    if (!config) return errorResponse("Backup not configured", 422);

    const res = await fetch(config.webhookUrl, {
      method: "HEAD",
      headers: { Authorization: `Bearer ${config.apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok
      ? jsonResponse({ ok: true, status: res.status })
      : jsonResponse({ ok: false, status: res.status, statusText: res.statusText }, res.status);
  },
  {
    logLabel: "Backup test API error",
    fallbackMessage: "Internal server error",
    onError: (err) =>
      err instanceof DOMException && err.name === "TimeoutError"
        ? errorResponse("Connection timed out", 504)
        : null,
  },
);
