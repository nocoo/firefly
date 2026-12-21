import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi, parseJsonBody } from "@/lib/api";
import { maskApiKey, validateBackyConfig, type BackyConfig } from "@/models/backup";
import { getBackyConfig, saveBackyConfig, clearBackyConfig } from "@/data/backup";

const opts = { logLabel: "Backup API error", fallbackMessage: "Internal server error" };

export const GET = withApi(async () => {
  const config = await getBackyConfig(getDb());
  return config
    ? jsonResponse({
        configured: true,
        webhookUrl: config.webhookUrl,
        apiKey: maskApiKey(config.apiKey),
      })
    : jsonResponse({ configured: false });
}, opts);

export const PUT = withApi(async (request) => {
  const parsed = await parseJsonBody<Partial<BackyConfig>>(request);
  if (!parsed.ok) return parsed.response;

  const db = getDb();
  const existing = await getBackyConfig(db);
  const validation = validateBackyConfig(parsed.data, !existing);
  if (!validation.valid) return errorResponse(validation.error);

  const apiKey = parsed.data.apiKey?.trim() ? parsed.data.apiKey : existing?.apiKey;
  if (!apiKey) return errorResponse("API Key is required");

  await saveBackyConfig(db, { webhookUrl: parsed.data.webhookUrl as string, apiKey });
  return jsonResponse({ saved: true });
}, opts);

export const DELETE = withApi(async () => {
  await clearBackyConfig(getDb());
  return jsonResponse({ cleared: true });
}, opts);
