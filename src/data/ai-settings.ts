import type { Db } from "@/lib/db";
import type { AiProvider, SdkType } from "@/services/ai";
import type { AuthType } from "@nocoo/next-ai";
import { buildSetClauses } from "@/data/core/sql";

interface AiSettingsRow {
  ai_provider: string;
  ai_api_key: string;
  ai_model: string;
  ai_base_url: string;
  ai_sdk_type: string;
  ai_auth_type: string;
}

export interface AiSettings {
  provider: AiProvider | "";
  apiKey: string;
  model: string;
  baseURL: string;
  sdkType: SdkType | "";
  authType: AuthType | "";
}

export interface UpdateAiSettingsInput {
  provider?: string;
  apiKey?: string;
  model?: string;
  baseURL?: string;
  sdkType?: string;
  authType?: string;
}

const DEFAULTS: AiSettings = {
  provider: "",
  apiKey: "",
  model: "",
  baseURL: "",
  sdkType: "",
  authType: "",
};

const AI_FIELDS: Record<string, string> = {
  provider: "ai_provider",
  apiKey: "ai_api_key",
  model: "ai_model",
  baseURL: "ai_base_url",
  sdkType: "ai_sdk_type",
  authType: "ai_auth_type",
};

function parseRow(row: AiSettingsRow): AiSettings {
  const rawAuth = row.ai_auth_type || "";
  return {
    provider: (row.ai_provider || "") as AiProvider | "",
    apiKey: row.ai_api_key || "",
    model: row.ai_model || "",
    baseURL: row.ai_base_url || "",
    sdkType: (row.ai_sdk_type || "") as SdkType | "",
    authType: rawAuth === "bearer" || rawAuth === "apiKey" ? rawAuth : "",
  };
}

export async function getAiSettings(db: Db): Promise<AiSettings> {
  const row = await db.firstOrNull<AiSettingsRow>(
    "SELECT ai_provider, ai_api_key, ai_model, ai_base_url, ai_sdk_type, ai_auth_type FROM site_settings WHERE id = 1",
  );
  return row ? parseRow(row) : { ...DEFAULTS };
}

export async function updateAiSettings(db: Db, input: UpdateAiSettingsInput): Promise<AiSettings> {
  const { setClauses, params } = buildSetClauses(input, AI_FIELDS);
  if (setClauses.length === 0) return getAiSettings(db);
  setClauses.push("updated_at = unixepoch()");
  await db.execute(`UPDATE site_settings SET ${setClauses.join(", ")} WHERE id = 1`, params);
  return getAiSettings(db);
}

export function maskApiKey(key: string): string {
  if (!key) return "";
  return `${"*".repeat(Math.max(0, key.length - 4))}${key.slice(-4)}`;
}

export const _testHelpers = { parseRow, maskApiKey, DEFAULTS };
