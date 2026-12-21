import { getDb } from "@/lib/db";
import { jsonResponse, withApi } from "@/lib/api";
import { listMediaYears } from "@/data/entities/media";

export const GET = withApi(async () => jsonResponse({ years: await listMediaYears(getDb()) }), {
  logLabel: "List media years error",
  fallbackMessage: "Failed to list media years",
});
