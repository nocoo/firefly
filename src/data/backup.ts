import type { Db } from "@/lib/db";
import type { BackyConfig } from "@/models/backup";

export async function getBackyConfig(db: Db): Promise<BackyConfig | null> {
  const row = await db.firstOrNull<{ backy_webhook_url: string; backy_api_key: string }>(
    "SELECT backy_webhook_url, backy_api_key FROM site_settings WHERE id = 1",
  );
  return row?.backy_webhook_url
    ? { webhookUrl: row.backy_webhook_url, apiKey: row.backy_api_key }
    : null;
}

export async function getBackyPullKey(db: Db): Promise<string | null> {
  const row = await db.firstOrNull<{ backy_pull_key: string }>(
    "SELECT backy_pull_key FROM site_settings WHERE id = 1",
  );
  return row?.backy_pull_key || null;
}

export async function saveBackyConfig(db: Db, config: BackyConfig): Promise<void> {
  await db.execute(
    "UPDATE site_settings SET backy_webhook_url = ?, backy_api_key = ?, updated_at = unixepoch() WHERE id = 1",
    [config.webhookUrl, config.apiKey],
  );
}

export function clearBackyConfig(db: Db): Promise<void> {
  return saveBackyConfig(db, { webhookUrl: "", apiKey: "" });
}

export async function saveBackyPullKey(db: Db, key: string): Promise<void> {
  await db.execute(
    "UPDATE site_settings SET backy_pull_key = ?, updated_at = unixepoch() WHERE id = 1",
    [key],
  );
}

export function clearBackyPullKey(db: Db): Promise<void> {
  return saveBackyPullKey(db, "");
}

export async function verifyBackyPullKey(db: Db, key: string): Promise<boolean> {
  if (!key) return false;
  const stored = await getBackyPullKey(db);
  return Boolean(stored && stored === key);
}
