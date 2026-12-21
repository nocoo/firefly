export interface BackyConfig {
  webhookUrl: string;
  apiKey: string;
}

export type ValidationResult = { valid: true } | { valid: false; error: string };

export interface BackyHistoryResponse {
  project_name: string;
  environment: string | null;
  total_backups: number;
  recent_backups: BackyBackupEntry[];
}

export interface BackyBackupEntry {
  id: string;
  tag: string;
  environment: string;
  file_size: number;
  is_single_json: number;
  created_at: string;
}

export interface BackyPushDetail {
  ok: boolean;
  message: string;
  durationMs?: number;
  request?: {
    tag: string;
    fileName: string;
    fileSizeBytes: number;
    backupStats: Record<string, number>;
  };
  response?: { status: number; body: unknown };
  history?: BackyHistoryResponse | undefined;
}

export interface BackupCounts {
  posts: number;
  categories: number;
  tags: number;
}

export function isValidWebhookUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

export function validateBackyConfig(
  config: Partial<BackyConfig>,
  requireApiKey = true,
): ValidationResult {
  if (!config.webhookUrl?.trim()) return { valid: false, error: "Webhook URL is required" };
  if (!isValidWebhookUrl(config.webhookUrl)) {
    return { valid: false, error: "Webhook URL is not a valid URL" };
  }
  if (requireApiKey && !config.apiKey?.trim())
    return { valid: false, error: "API Key is required" };
  return { valid: true };
}

export function maskApiKey(key: string): string {
  if (key.length < 10) return "\u2022".repeat(key.length);
  return key.slice(0, 4) + "\u2022".repeat(key.length - 8) + key.slice(-4);
}

export function getBackyEnvironment(): "prod" | "dev" {
  return process.env.NODE_ENV === "production" ? "prod" : "dev";
}

export function buildBackyTag(
  version: string,
  counts: BackupCounts,
  rand: string,
  date?: string,
): string {
  const d = date ?? new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  return `v${version}-${d}-${rand}-${counts.posts}post-${counts.categories}cat-${counts.tags}tag`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTimeAgo(dateStr: string): string {
  const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}
