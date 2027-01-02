"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
import { Textarea } from "@nocoo/basalt/components/textarea";
import { toast } from "@nocoo/basalt/components/toast";
import { NewAgentModal } from "@/components/admin/ai-agents-manager";
import { slugify } from "@/models/post";
import type { AiAgent, Category } from "@/models/types";
import { AvatarUploader } from "./avatar-uploader";
import { AdminPageHeader } from "./page-header";

const EMPTY_CATEGORY = "__empty__";
const toAsciiSlug = (s: string) =>
  slugify(s)
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 64);

export function AiAgentForm({
  agent,
  categories,
  initialAvatarUrl,
}: {
  agent: AiAgent | null;
  categories: Category[];
  initialAvatarUrl: string | null;
}) {
  const router = useRouter();
  const isNew = !agent;

  const [name, setName] = useState(agent?.name ?? "");
  const [slug, setSlug] = useState(agent?.slug ?? "");
  const [description, setDescription] = useState(agent?.description ?? "");
  const [categoryId, setCategoryId] = useState(agent?.category_id ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [saving, setSaving] = useState(false);
  const [newAgent, setNewAgent] = useState<{
    agentName: string;
    agentId: string;
    prompt: string;
  } | null>(null);
  const [slugEdited, setSlugEdited] = useState(Boolean(agent));

  useEffect(() => {
    if (!slugEdited && !agent) setSlug(toAsciiSlug(name));
  }, [name, slugEdited, agent]);

  const handleSave = async () => {
    if (!name.trim()) return toast.danger("请输入名称");
    if (!slug.trim()) return toast.danger("请输入标识符");
    if (!categoryId) return toast.danger("请选择分类");

    setSaving(true);
    try {
      const base = {
        name: name.trim(),
        slug: slug.trim(),
        description: description.trim() || null,
      };
      const res = await fetch(isNew ? "/api/admin/ai-agents" : `/api/admin/ai-agents/${agent.id}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isNew ? { ...base, categoryId } : base),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save");

      if (isNew) {
        setNewAgent({ agentName: data.agent.name, agentId: data.agent.id, prompt: data.prompt });
      } else {
        toast.success("代理保存成功");
        router.push("/admin/ai-agents");
        router.refresh();
      }
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : "Failed to save agent");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isNew ? "创建 AI 代理" : "编辑 AI 代理"}
        description={
          isNew
            ? "创建 AI 代理并设置名称、分类与内容生成身份。"
            : "更新 AI 代理的名称、分类与内容生成身份。"
        }
        backHref="/admin/ai-agents"
        backLabel="返回 AI 代理"
      />

      <LayerCard>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <Field label="名称 *">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如：科技写手"
              />
            </Field>
            <Field label="标识符 *" hint="URL 友好的标识符（小写字母、数字、连字符）">
              <Input
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(toAsciiSlug(e.target.value));
                }}
                placeholder="如：tech-writer"
                className="font-mono"
              />
            </Field>
            <Field
              htmlFor="ai-agent-category"
              label="分类 *"
              hint={isNew ? "代理只能在此分类下创建文章" : "分类创建后无法更改"}
            >
              <Select
                value={categoryId || EMPTY_CATEGORY}
                onValueChange={(next) => setCategoryId(next === EMPTY_CATEGORY ? "" : next)}
                disabled={!isNew}
              >
                <SelectTrigger id="ai-agent-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EMPTY_CATEGORY}>选择分类...</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="描述">
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="代理的可选描述"
                rows={3}
              />
            </Field>
            {!isNew && agent && (
              <Field label="Author ID" hint="通过 MCP 创建文章时，在 author_id 字段使用此 ID">
                <div className="rounded-basalt-md border border-basalt-border bg-basalt-card px-3 py-2">
                  <code className="break-all select-all font-mono text-xs text-basalt-foreground">
                    {agent.id}
                  </code>
                </div>
              </Field>
            )}
          </div>

          {!isNew && agent && (
            <AvatarUploader
              endpoint={`/api/admin/ai-agents/${agent.id}/avatar`}
              name={name}
              avatarUrl={avatarUrl}
              onAvatarChange={setAvatarUrl}
              hint="正方形图片，至少 256×256 像素"
            />
          )}
        </div>

        <div className="mt-6 flex items-center gap-3 border-t border-basalt-border pt-6">
          <Button onClick={handleSave} disabled={saving} loading={saving}>
            {isNew ? "创建代理" : "保存更改"}
          </Button>
          <Button variant="outline" onClick={() => router.push("/admin/ai-agents")}>
            取消
          </Button>
        </div>
      </LayerCard>

      {newAgent && (
        <NewAgentModal
          {...newAgent}
          onClose={() => {
            setNewAgent(null);
            router.push("/admin/ai-agents");
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
