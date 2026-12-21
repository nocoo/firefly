"use client";

import { useState } from "react";
import { Button } from "@nocoo/basalt/components/button";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@nocoo/basalt/components/select";
import type { AuthType } from "@nocoo/next-ai";
import type { AiProvider, SdkType } from "@/services/ai";
import { AdminPageHeader } from "./page-header";

const EMPTY = "__empty__";

export interface ProviderOption {
  id: AiProvider;
  label: string;
  models: string[];
  defaultModel: string;
}

interface AiSettingsFormProps {
  settings: {
    provider: AiProvider | "";
    apiKey: string;
    hasApiKey: boolean;
    model: string;
    baseURL: string;
    sdkType: SdkType | "";
    authType: AuthType | "";
  };
  providers: ProviderOption[];
}

function OptionSelect({
  id,
  value,
  onChange,
  emptyLabel,
  options,
  className = "max-w-xs",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  emptyLabel: string;
  options: Array<[string, string]>;
  className?: string;
}) {
  return (
    <Select value={value || EMPTY} onValueChange={(v) => onChange(v === EMPTY ? "" : v)}>
      <SelectTrigger id={id} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={EMPTY}>{emptyLabel}</SelectItem>
        {options.map(([val, label]) => (
          <SelectItem key={val} value={val}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AiSettingsForm({ settings, providers }: AiSettingsFormProps) {
  const [provider, setProvider] = useState<AiProvider | "">(settings.provider);
  const [model, setModel] = useState(settings.model);
  const [apiKey, setApiKey] = useState("");
  const [baseURL, setBaseURL] = useState(settings.baseURL);
  const [sdkType, setSdkType] = useState<SdkType | "">(settings.sdkType);
  const [authType, setAuthType] = useState<AuthType | "">(settings.authType);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const isCustom = provider === "custom";
  const selectedProvider = providers.find((p) => p.id === provider);

  const handleProviderChange = (next: AiProvider | "") => {
    setProvider(next);
    setModel("");
    if (next !== "custom") {
      setBaseURL("");
      setSdkType("");
      setAuthType("");
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const body: Record<string, string> = {
        provider,
        ...(apiKey ? { apiKey } : {}),
        ...(model ? { model } : {}),
        ...(isCustom ? { baseURL, sdkType, authType } : {}),
      };
      const res = await fetch("/api/settings/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "保存 AI 设置失败。");
      setApiKey("");
      setMessage({ ok: true, text: "AI 设置已保存。" });
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : "保存 AI 设置失败。",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!provider || (!settings.hasApiKey && !apiKey)) {
      setMessage({ ok: false, text: "请先配置服务商和 API Key。" });
      return;
    }
    if (apiKey || provider !== settings.provider || model !== settings.model) await handleSave();
    setTesting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/ai/test", { method: "POST" });
      const raw = await res.text();
      let data: { error?: string; model?: string } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        if (!res.ok)
          throw new Error(`服务器返回 HTTP ${res.status}：${raw.slice(0, 200).trim() || "无内容"}`);
      }
      if (!res.ok) throw new Error(data.error ?? "Test failed");
      setMessage({ ok: true, text: `连接成功！模型：${data.model}` });
    } catch (error) {
      setMessage({
        ok: false,
        text: `连接失败：${error instanceof Error ? error.message : "Unknown error"}`,
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="AI 设置"
        description="配置 AI 内容生成服务商、模型及连接认证。"
        backHref="/admin"
        backLabel="返回管理"
      />

      <LayerCard>
        <LayerCard.Header>
          <LayerCard.Title>服务商 &amp; 模型</LayerCard.Title>
        </LayerCard.Header>
        <LayerCard.Body className="space-y-5">
          <Field
            htmlFor="ai-provider"
            label="AI 服务商"
            hint="选择 AI 服务商。内置服务商会自动填充 URL 和协议。"
          >
            <OptionSelect
              id="ai-provider"
              value={provider}
              onChange={(v) => handleProviderChange(v as AiProvider | "")}
              emptyLabel="请选择服务商"
              options={providers.map((p) => [p.id, p.label])}
            />
          </Field>

          {provider && (
            <Field
              htmlFor="ai-model"
              label="模型"
              hint={`留空则使用服务商的默认模型。${selectedProvider?.defaultModel ? ` (${selectedProvider.defaultModel})` : ""}`}
            >
              {selectedProvider && selectedProvider.models.length > 0 ? (
                <OptionSelect
                  id="ai-model"
                  value={model}
                  onChange={setModel}
                  emptyLabel={`${selectedProvider.defaultModel} (default)`}
                  options={selectedProvider.models
                    .filter((m) => m !== selectedProvider.defaultModel)
                    .map((m) => [m, m])}
                  className="max-w-sm"
                />
              ) : (
                <Input
                  id="ai-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="例如 claude-sonnet-4-20250514"
                  className="max-w-sm"
                />
              )}
            </Field>
          )}
        </LayerCard.Body>
      </LayerCard>

      {provider && (
        <LayerCard>
          <LayerCard.Header>
            <LayerCard.Title>认证</LayerCard.Title>
          </LayerCard.Header>
          <LayerCard.Body>
            <Field label="API Key" hint="API 密钥将会安全存储。">
              <Input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={settings.hasApiKey ? settings.apiKey : "sk-..."}
                className="max-w-md"
              />
            </Field>
          </LayerCard.Body>
        </LayerCard>
      )}

      {isCustom && (
        <LayerCard>
          <LayerCard.Header>
            <LayerCard.Title>自定义服务商</LayerCard.Title>
          </LayerCard.Header>
          <LayerCard.Body className="space-y-5">
            <Field label="Base URL" hint="自定义服务商的 API 端点。">
              <Input
                type="url"
                value={baseURL}
                onChange={(e) => setBaseURL(e.target.value)}
                placeholder="https://api.example.com/v1"
                className="max-w-md"
              />
            </Field>
            <Field htmlFor="ai-sdk-type" label="SDK 协议" hint="API 使用的协议类型。">
              <OptionSelect
                id="ai-sdk-type"
                value={sdkType}
                onChange={(v) => setSdkType(v as SdkType | "")}
                emptyLabel="Select protocol"
                options={[
                  ["anthropic", "Anthropic"],
                  ["openai", "OpenAI"],
                ]}
              />
            </Field>
            <Field
              htmlFor="ai-auth-type"
              label="认证头"
              hint="默认 Anthropic 协议使用 x-api-key；如果上游网关（如 manifest）只接受 Authorization: Bearer，请选择 Force Bearer。"
            >
              <OptionSelect
                id="ai-auth-type"
                value={authType}
                onChange={(v) => setAuthType(v as AuthType | "")}
                emptyLabel="Default (x-api-key / Bearer)"
                options={[["bearer", "Force Bearer"]]}
              />
            </Field>
          </LayerCard.Body>
        </LayerCard>
      )}

      {message && (
        <p className={`text-sm ${message.ok ? "text-basalt-success" : "text-basalt-destructive"}`}>
          {message.text}
        </p>
      )}

      {provider && (
        <div className="flex items-center gap-3">
          <Button disabled={saving} loading={saving} onClick={handleSave}>
            {saving ? "保存中..." : "保存设置"}
          </Button>
          <Button
            variant="secondary"
            disabled={testing || saving}
            loading={testing}
            onClick={handleTest}
          >
            {testing ? "测试中..." : "测试连接"}
          </Button>
        </div>
      )}
    </div>
  );
}
