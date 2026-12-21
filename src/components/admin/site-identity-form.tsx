"use client";

import { type ChangeEvent, type ClipboardEvent, type ReactNode, useRef, useState } from "react";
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
import { X } from "@nocoo/basalt/icons";
import type { SiteSettings, SocialLink } from "@/data/settings";
import { useSettingsImage } from "@/hooks/use-settings-image";
import { isImageUrl } from "@/models/wechat";
import { AvatarUploader } from "./avatar-uploader";
import { AdminPageHeader } from "./page-header";

const BRAND_OPTS = [
  ["github", "GitHub"],
  ["x", "X (Twitter)"],
  ["facebook", "Facebook"],
  ["linkedin", "LinkedIn"],
  ["email", "Email"],
  ["resume", "Resume"],
] as const;

const WECHAT_IMAGES = [
  ["wechat-qr-image", "二维码图片", "wechatQrImageUrl"],
  ["wechat-avatar", "公众号头像", "wechatAvatarUrl"],
] as const;

type FieldKey = "siteName" | "siteTagline" | "authorEmail";
type FieldSpec = readonly [FieldKey, string, string, string, number, "email"?];
const SITE_FIELDS: readonly FieldSpec[] = [
  ["siteName", "站点名称", "博客名称，显示在标题栏、侧边栏和 Meta 标签中。", "我的博客", 255],
  ["siteTagline", "标语", "显示在侧边栏的简短座右铭或标语。", "一个关于……的个人博客", 500],
];
const EMAIL_HINT = "用于 RSS 订阅的 managingEditor 字段。与人类作者邮箱无关。可选。";
const EMAIL_FIELD: FieldSpec = [
  "authorEmail",
  "作者邮箱",
  EMAIL_HINT,
  "hello@example.com",
  255,
  "email",
];

const IMG_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,image/avif";
const IMG_PH = "https://example.com/image.png 或 /image.png";
const IMG_CLS = "h-20 w-20 shrink-0 rounded-widget bg-basalt-bright object-contain";
const RM_CLS =
  "shrink-0 rounded px-2 py-2 text-xs text-basalt-destructive transition-colors hover:text-basalt-destructive/80";
const ADD_CLS = "text-xs text-basalt-primary transition-colors hover:text-basalt-primary/80";
const SOCIAL_DESC = "显示在博客侧边栏的链接。选择平台并输入 URL。";
const WECHAT_DESC =
  "显示在博客侧边栏。填写现成二维码图片，头像单独显示在二维码中央；清空名称或二维码可隐藏卡片。";

type SecProps = {
  title: string;
  desc?: string;
  padding?: "lg";
  bodyClass?: string;
  children: ReactNode;
};
const Section = ({ title, desc, padding, bodyClass, children }: SecProps) => (
  <LayerCard {...(padding ? { padding } : {})}>
    <LayerCard.Header>
      <LayerCard.Title>{title}</LayerCard.Title>
      {desc && <LayerCard.Description>{desc}</LayerCard.Description>}
    </LayerCard.Header>
    <LayerCard.Body className={bodyClass}>{children}</LayerCard.Body>
  </LayerCard>
);

type ImgProps = { id: string; label: string; value: string; onChange: (url: string) => void };
function WechatImageField({ id, label, value, onChange }: ImgProps) {
  const picker = useRef<HTMLInputElement>(null);
  const { upload, uploading, error } = useSettingsImage(onChange);

  const onPaste = (e: ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (!file || uploading) return;
    e.preventDefault();
    void upload(file);
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void upload(f);
    e.target.value = "";
  };
  const onText = (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value);
  const pick = () => picker.current?.click();
  const clear = () => onChange("");
  const btn = { size: "sm" as const, disabled: uploading };
  const fileAria = `选择${label}文件`;

  return (
    <div className="space-y-2" onPaste={onPaste}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-start gap-3">
        {value && isImageUrl(value) && (
          <img src={value} alt={`${label}预览`} width={80} height={80} className={IMG_CLS} />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <Input
            id={id}
            value={value}
            disabled={uploading}
            maxLength={2048}
            onChange={onText}
            placeholder={IMG_PH}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button {...btn} variant="outline" onClick={pick}>
              {uploading ? "上传中..." : `上传${label}`}
            </Button>
            {value && (
              <Button {...btn} variant="ghost" onClick={clear}>
                清除{label}
              </Button>
            )}
            <span className="text-xs text-basalt-muted-foreground">
              支持粘贴图片，上传后需保存设置
            </span>
          </div>
          <input
            ref={picker}
            type="file"
            accept={IMG_ACCEPT}
            aria-label={fileAria}
            className="sr-only"
            disabled={uploading}
            onChange={onFile}
          />
          {error && (
            <p role="alert" className="text-xs text-basalt-destructive">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function SiteIdentityForm(p: { settings: SiteSettings; logoUrl: string | null }) {
  const [logoUrl, setLogoUrl] = useState(p.logoUrl);
  const [form, setForm] = useState(p.settings);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const patch = (next: Partial<SiteSettings>) => setForm((prev) => ({ ...prev, ...next }));
  const bind =
    (key: keyof SiteSettings) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      patch({ [key]: e.target.value });
  const setKey = (key: keyof SiteSettings) => (v: string) => patch({ [key]: v });
  const setLink = (idx: number, next: SocialLink) =>
    patch({ socialLinks: form.socialLinks.map((it, i) => (i === idx ? next : it)) });
  const removeLink = (idx: number) =>
    patch({ socialLinks: form.socialLinks.filter((_, i) => i !== idx) });
  const addLink = () =>
    patch({ socialLinks: [...form.socialLinks, { name: "", url: "", brand: "github" }] });

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const { siteName, siteTagline, siteDescription, authorEmail, twitterHandle, socialLinks } =
        form;
      const body = {
        siteName,
        siteTagline,
        siteDescription,
        authorEmail,
        twitterHandle,
        socialLinks,
        wechat_name: form.wechatName,
        wechat_qr_image_url: form.wechatQrImageUrl,
        wechat_avatar_url: form.wechatAvatarUrl,
      };
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "保存设置失败。");
      setMessage({ ok: true, text: "设置已保存。" });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "保存设置失败。" });
    } finally {
      setSaving(false);
    }
  };

  const renderField = ([key, label, hint, placeholder, maxLength, type]: FieldSpec) => (
    <Field key={key} label={label} hint={hint}>
      <Input
        {...(type ? { type } : {})}
        value={form[key]}
        onChange={bind(key)}
        placeholder={placeholder}
        maxLength={maxLength}
        className="max-w-md"
      />
    </Field>
  );

  const onTw = (e: ChangeEvent<HTMLInputElement>) =>
    patch({ twitterHandle: e.target.value.replace(/^@/, "") });
  const onDesc = bind("siteDescription");
  const onWechat = bind("wechatName");

  const renderLink = (link: SocialLink, idx: number) => {
    const { name, url, brand } = link;
    const set = (k: "name" | "url") => (e: ChangeEvent<HTMLInputElement>) =>
      setLink(idx, { ...link, [k]: e.target.value });
    const rm = () => removeLink(idx);
    return (
      <div key={idx} className="flex items-start gap-2">
        <Select value={brand} onValueChange={(b) => setLink(idx, { ...link, brand: b })}>
          <SelectTrigger aria-label={name.trim() || "社交平台"} className="w-32 shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BRAND_OPTS.map(([v, label]) => (
              <SelectItem key={v} value={v}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input value={name} onChange={set("name")} placeholder="名称" className="w-28 shrink-0" />
        <Input value={url} onChange={set("url")} placeholder="链接" className="flex-1" />
        <button type="button" onClick={rm} className={RM_CLS} title="移除" aria-label="移除">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  };

  const { twitterHandle, wechatName, siteDescription, socialLinks } = form;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="站点身份"
        description="维护博客名称、标语、介绍、Logo 与社交平台资料。"
        backHref="/admin"
        backLabel="返回管理"
      />
      <Section title="站点图标" desc="上传一张正方形图片，将用作站点 favicon 和登录页头像。">
        <AvatarUploader
          endpoint="/api/upload/logo"
          name="Site logo"
          avatarUrl={logoUrl}
          onAvatarChange={setLogoUrl}
          shape="circle"
          emptyKind="image"
          uploadLabel="上传图标"
          hint="图片必须为正方形（宽高相等）。"
        />
      </Section>
      <Section title="站点信息" bodyClass="space-y-5">
        {SITE_FIELDS.map(renderField)}
        <Field label="站点描述" hint="用于 Meta Description 和 llms.txt。建议不超过几句话。">
          <Textarea
            value={siteDescription}
            onChange={onDesc}
            placeholder="一个关于技术、设计和生活的博客。"
            maxLength={1000}
            rows={3}
            className="max-w-lg"
          />
        </Field>
      </Section>
      <Section title="作者信息" bodyClass="space-y-5">
        {renderField(EMAIL_FIELD)}
        <Field label="Twitter/X 用户名" hint="用于 Twitter Card Meta 标签。无需 @ 前缀。">
          <div className="flex max-w-xs items-center gap-1">
            <span className="text-sm text-basalt-muted-foreground">@</span>
            <Input value={twitterHandle} onChange={onTw} placeholder="username" maxLength={50} />
          </div>
        </Field>
      </Section>
      <Section title="社交链接" desc={SOCIAL_DESC} bodyClass="space-y-3">
        {socialLinks.map(renderLink)}
        <button type="button" onClick={addLink} className={ADD_CLS}>
          + 添加链接
        </button>
      </Section>
      <Section title="微信公众号" desc={WECHAT_DESC} padding="lg" bodyClass="space-y-4">
        <Field htmlFor="wechat-name" label="公众号名称">
          <Input id="wechat-name" maxLength={255} value={wechatName} onChange={onWechat} />
        </Field>
        <div className="grid gap-5 lg:grid-cols-2">
          {WECHAT_IMAGES.map(([id, l, k]) => (
            <WechatImageField key={k} id={id} label={l} value={form[k]} onChange={setKey(k)} />
          ))}
        </div>
      </Section>
      {message && (
        <p className={`text-sm ${message.ok ? "text-basalt-success" : "text-basalt-destructive"}`}>
          {message.text}
        </p>
      )}
      <Button disabled={saving} loading={saving} onClick={handleSave}>
        {saving ? "保存中..." : "保存设置"}
      </Button>
    </div>
  );
}
