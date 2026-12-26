"use client";

import { useEffect, useState } from "react";
import { Button, LinkButton } from "@nocoo/basalt/components/button";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { SegmentControl } from "@nocoo/basalt/components/segment-control";
import { ExternalLink } from "@nocoo/basalt/icons";
import type { FontStyle, SiteSettings } from "@/data/settings";
import { CopyButton } from "./copy-button";
import { AdminPageHeader } from "./page-header";

const INTERNAL_URLS = [
  { label: "Sitemap", path: "/sitemap.xml" },
  { label: "Robots.txt", path: "/robots.txt" },
  { label: "RSS Feed", path: "/feed.xml" },
  { label: "LLMs.txt", path: "/llms.txt" },
];

export function SettingsForm({ settings }: { settings: SiteSettings }) {
  const [postsPerPage, setPostsPerPage] = useState(String(settings.postsPerPage));
  const [commentsEnabled, setCommentsEnabled] = useState(settings.commentsEnabled);
  const [fontStyle, setFontStyle] = useState<FontStyle>(settings.fontStyle);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const n = Number(postsPerPage);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        setMessage({ type: "error", text: "每页文章数必须为 1 到 100 之间的整数。" });
        return;
      }
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postsPerPage: n, commentsEnabled, fontStyle }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "保存设置失败。");
      }
      setMessage({ type: "success", text: "设置已保存。" });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "保存设置失败。",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="设置"
        description="管理博客展示选项、文章分页及站点公开元信息。"
        backHref="/admin"
        backLabel="返回管理"
      />

      <LayerCard>
        <LayerCard.Header>
          <LayerCard.Title>显示设置</LayerCard.Title>
        </LayerCard.Header>
        <LayerCard.Body className="space-y-4">
          <Field label="每页文章数" hint="每页显示的文章数量（1–100）。">
            <Input
              type="number"
              min={1}
              max={100}
              value={postsPerPage}
              onChange={(e) => setPostsPerPage(e.target.value)}
              className="max-w-32"
            />
          </Field>
          <Field
            label="正文字体风格"
            hint="博客正文的排版风格。苹方：全苹方（默认）；经典：宋体正文 + 楷体标题；衬线：全宋体；无衬线：全黑体。"
          >
            <SegmentControl
              appearance="surface"
              options={[
                { value: "pingfang", label: "苹方" },
                { value: "classic", label: "经典" },
                { value: "serif", label: "衬线" },
                { value: "sans", label: "无衬线" },
              ]}
              value={fontStyle}
              onValueChange={(v) => setFontStyle(v as FontStyle)}
            />
          </Field>
        </LayerCard.Body>
      </LayerCard>

      <LayerCard>
        <LayerCard.Header>
          <LayerCard.Title>内容设置</LayerCard.Title>
        </LayerCard.Header>
        <LayerCard.Body>
          <Field label="评论功能" hint="全局评论开关。关闭后所有文章的评论区都将隐藏。">
            <SegmentControl
              appearance="surface"
              options={[
                { value: "on", label: "开启" },
                { value: "off", label: "关闭" },
              ]}
              value={commentsEnabled ? "on" : "off"}
              onValueChange={(v) => setCommentsEnabled(v === "on")}
            />
          </Field>
        </LayerCard.Body>
      </LayerCard>

      <LayerCard>
        <LayerCard.Header>
          <LayerCard.Title>内部功能链接</LayerCard.Title>
          <LayerCard.Description>
            这些链接可用于提交搜索引擎或订阅 RSS。点击复制按钮快速复制。
          </LayerCard.Description>
        </LayerCard.Header>
        <LayerCard.Body className="space-y-2">
          {INTERNAL_URLS.map(({ label, path }) => {
            const fullUrl = `${origin}${path}`;
            return (
              <div
                key={path}
                className="flex items-center gap-2 rounded-basalt-md border border-basalt-border bg-basalt-card px-3 py-2"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-basalt-foreground">
                  {fullUrl}
                </span>
                <span className="shrink-0 text-xs text-basalt-muted-foreground">{label}</span>
                <CopyButton text={fullUrl} variant="ghost" title="复制链接" />
                <LinkButton
                  href={fullUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`打开 ${label}`}
                  title={`打开 ${label}`}
                >
                  <ExternalLink aria-hidden="true" />
                </LinkButton>
              </div>
            );
          })}
        </LayerCard.Body>
      </LayerCard>

      {message && (
        <p
          className={`text-sm ${message.type === "success" ? "text-basalt-success" : "text-basalt-danger"}`}
        >
          {message.text}
        </p>
      )}

      <Button disabled={saving} loading={saving} onClick={handleSave}>
        {saving ? "保存中..." : "保存设置"}
      </Button>
    </div>
  );
}
