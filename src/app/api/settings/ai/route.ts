import { z } from "zod";
import { getDb } from "@/lib/db";
import { jsonResponse, withApi, parseJsonBody } from "@/lib/api";
import {
  getAiSettings,
  updateAiSettings,
  maskApiKey,
  type AiSettings,
  type UpdateAiSettingsInput,
} from "@/data/ai-settings";
import { isValidProvider } from "@/services/ai";

const aiSettingsSchema = z.object({
  provider: z
    .string()
    .refine((v) => v === "" || isValidProvider(v), "Invalid provider")
    .optional(),
  sdkType: z.enum(["", "openai", "anthropic"], { error: "Invalid SDK type" }).optional(),
  authType: z.enum(["", "apiKey", "bearer"], { error: "Invalid auth type" }).optional(),
  apiKey: z.string().optional(),
  model: z.string().optional(),
  baseURL: z.string().optional(),
});

const formatResponse = (settings: AiSettings) =>
  jsonResponse({
    ...settings,
    apiKey: maskApiKey(settings.apiKey),
    hasApiKey: !!settings.apiKey,
  });

export const GET = withApi(async () => formatResponse(await getAiSettings(getDb())));

export const PUT = withApi(async (request) => {
  const parsed = await parseJsonBody(request, aiSettingsSchema);
  if (!parsed.ok) return parsed.response;
  return formatResponse(await updateAiSettings(getDb(), parsed.data as UpdateAiSettingsInput));
});
