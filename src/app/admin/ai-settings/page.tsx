import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { getAiSettings, maskApiKey } from "@/data/ai-settings";
import { AiSettingsForm } from "@/components/admin/ai-settings-form";
import { BUILTIN_PROVIDERS, CUSTOM_PROVIDER_INFO } from "@nocoo/next-ai";

export const metadata: Metadata = { title: "AI 设置" };

export default async function AiSettingsPage() {
  const settings = await getAiSettings(getDb());
  const providers = [
    ...Object.values(BUILTIN_PROVIDERS),
    { ...CUSTOM_PROVIDER_INFO, baseURL: "", sdkType: "" as const },
  ];
  return (
    <AiSettingsForm
      settings={{ ...settings, apiKey: maskApiKey(settings.apiKey), hasApiKey: !!settings.apiKey }}
      providers={providers}
    />
  );
}
