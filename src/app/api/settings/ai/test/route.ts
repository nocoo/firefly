import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { getAiSettings } from "@/data/ai-settings";
import { resolveAiConfig, type AiProvider, type SdkType } from "@/services/ai";
import { createAiModel } from "@nocoo/next-ai/server";
import { generateText } from "ai";

type UpstreamError = Error & { statusCode?: number; responseBody?: string; url?: string };

export const POST = withApi(
  async () => {
    const settings = await getAiSettings(getDb());
    if (!settings.provider || !settings.apiKey) {
      return errorResponse("AI provider and API key must be configured first", 400);
    }

    const config = resolveAiConfig({
      provider: settings.provider as AiProvider,
      apiKey: settings.apiKey,
      model: settings.model,
      ...(settings.baseURL && { baseURL: settings.baseURL }),
      ...(settings.sdkType && { sdkType: settings.sdkType as SdkType }),
      ...(settings.authType && { authType: settings.authType }),
    });

    const { text } = await generateText({
      model: createAiModel(config),
      prompt: "Reply with exactly: OK",
      maxOutputTokens: 10,
    });
    return jsonResponse({
      success: true,
      response: text.trim(),
      model: config.model,
      provider: config.provider,
    });
  },
  {
    onError: (err) => {
      const e = err as UpstreamError;
      const status = typeof e.statusCode === "number" ? e.statusCode : 502;
      let detail = e.message ?? "Unknown error";
      if (e.responseBody) {
        try {
          const parsed = JSON.parse(e.responseBody) as {
            error?: { message?: string } | string;
            message?: string;
          };
          const inner =
            typeof parsed.error === "string"
              ? parsed.error
              : (parsed.error?.message ?? parsed.message);
          if (inner) detail = inner;
        } catch {
          // responseBody not JSON — keep baseMessage
        }
      }
      return errorResponse(e.url ? `${detail} (upstream: ${e.url})` : detail, status);
    },
  },
);
