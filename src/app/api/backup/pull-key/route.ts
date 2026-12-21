import { getDb } from "@/lib/db";
import { jsonResponse, withApi } from "@/lib/api";
import { getBackyPullKey, saveBackyPullKey, clearBackyPullKey } from "@/data/backup";

const opts = { logLabel: "Backup pull-key API error", fallbackMessage: "Internal server error" };

export const GET = withApi(async () => {
  const key = await getBackyPullKey(getDb());
  return key ? jsonResponse({ configured: true, key }) : jsonResponse({ configured: false });
}, opts);

export const POST = withApi(async () => {
  const key = crypto.randomUUID();
  await saveBackyPullKey(getDb(), key);
  return jsonResponse({ key });
}, opts);

export const DELETE = withApi(async () => {
  await clearBackyPullKey(getDb());
  return jsonResponse({ revoked: true });
}, opts);
