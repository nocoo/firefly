import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import type { BackyHistoryResponse } from "@/models/backup";
import { getBackyConfig } from "@/data/backup";

export const GET = withApi(
  async () => {
    const config = await getBackyConfig(getDb());
    if (!config) return errorResponse("Backup not configured", 422);

    const res = await fetch(config.webhookUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${config.apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return errorResponse(
        `Failed to fetch history (${res.status})`,
        res.status >= 500 ? 502 : res.status,
      );
    }
    return jsonResponse((await res.json()) as BackyHistoryResponse);
  },
  {
    logLabel: "Backup history API error",
    fallbackMessage: "Internal server error",
    onError: (err) =>
      err instanceof DOMException && err.name === "TimeoutError"
        ? errorResponse("History fetch timed out", 504)
        : null,
  },
);
