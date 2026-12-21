"use client";

import { type ChangeEvent, useState } from "react";
import { Button } from "@nocoo/basalt/components/button";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@nocoo/basalt/components/select";
import { Textarea } from "@nocoo/basalt/components/textarea";
import { toast } from "@nocoo/basalt/components/toast";
import { Sparkles } from "@nocoo/basalt/icons";
import type { AiAgent, Category, Human, PostStatus, Tag } from "@/models/types";
import { type AuthorSelection, POST_STATUS_LABELS } from "./post-form-helpers";

export interface ReferenceState {
  url: string;
  title: string;
  description: string;
  image: string;
}

interface PostMetaFieldsProps {
  excerpt: string;
  onExcerptChange: (next: string) => void;
  postSlug?: string;
  status: PostStatus;
  onStatusChange: (next: PostStatus) => void;
  categoryId: string;
  onCategoryChange: (next: string) => void;
  categories: Category[];
  author: AuthorSelection | null;
  onAuthorChange: (next: AuthorSelection) => void;
  humans: Human[];
  agents: AiAgent[];
  publishedAtLocal: string;
  onPublishedAtChange: (next: string) => void;
  tags: Tag[];
  selectedTags: string[];
  onToggleTag: (id: string) => void;
  featuredImage: string;
  onFeaturedImageChange: (next: string) => void;
}

type Opt = [string, string];
type UnfurlRes = Partial<ReferenceState> & { bodyText?: string };
const EMPTY_CAT = "__empty__";
const NO_AUTHOR = "__unselected__";
const STATUS_OPTS = Object.entries(POST_STATUS_LABELS) as [PostStatus, string][];
const AI_CLS =
  "inline-flex items-center gap-1 text-xs text-basalt-primary transition-colors hover:text-basalt-primary/80 disabled:opacity-50";
const DATE_CLS =
  "w-full rounded-widget border border-basalt-border bg-basalt-secondary px-3 py-2 text-sm text-basalt-foreground focus:outline-none focus:ring-2 focus:ring-basalt-ring sm:w-auto";
const TAG_CLS =
  "inline-flex items-center rounded-full px-3 py-1 text-xs font-medium transition-colors";
const TAG_ON = "bg-basalt-primary text-basalt-primary-foreground";
const TAG_OFF =
  "bg-basalt-secondary text-basalt-muted-foreground hover:bg-basalt-accent hover:text-basalt-foreground";
const MUTED_XS = "text-xs text-basalt-muted-foreground";
const LBL_CLS = "text-sm font-medium text-basalt-foreground";
const PAD = "px-3 py-1.5";
const EX_PH = "文章的简要描述...";
const URL_PH = "https://github.com/...";

const onVal =
  (fn: (v: string) => void) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    fn(e.target.value);

async function postJson<T>(url: string, body?: unknown): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      ...(body !== undefined
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    });
    const data = await res.json();
    if (res.ok) return data as T;
    toast.danger(data.error || "保存文章失败");
  } catch {
    toast.danger("保存文章失败");
  }
  return null;
}

const optLabel = (text: string, hint: string) => (
  <>
    {text} <span className="font-normal text-basalt-muted-foreground">（{hint}）</span>
  </>
);

const aiBtn = (busy: boolean, label: string, busyLabel: string, onClick: () => void) => (
  <button type="button" onClick={onClick} disabled={busy} className={AI_CLS}>
    <Sparkles className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
    {busy ? busyLabel : label}
  </button>
);

const selectField = (
  id: string,
  label: string,
  value: string,
  onChange: (v: string) => void,
  opts: Opt[],
) => (
  <Field htmlFor={id} label={label}>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {opts.map(([v, text]) => (
          <SelectItem key={v} value={v}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </Field>
);

export function PostMetaFields(p: PostMetaFieldsProps) {
  const [gen, setGen] = useState(false);

  const onGenerate = async () => {
    if (!p.postSlug) return;
    setGen(true);
    const data = await postJson<{ excerpt?: string }>(`/api/posts/${p.postSlug}/excerpt`);
    if (data) p.onExcerptChange(data.excerpt ?? "");
    setGen(false);
  };

  const catOpts: Opt[] = [[EMPTY_CAT, "无分类"], ...p.categories.map((c): Opt => [c.id, c.name])];
  const authorOpts: Opt[] = [
    ...p.humans.map((h): Opt => [`human:${h.id}`, h.name]),
    ...p.agents.map((a): Opt => [`agent:${a.id}`, `${a.name} (AI)`]),
  ];
  const onAuthor = (next: string) => {
    const [kind, id] = next.split(":");
    if ((kind === "human" || kind === "agent") && id) p.onAuthorChange({ kind, id });
  };
  const onStatus = (v: string) => p.onStatusChange(v as PostStatus);
  const onCat = (v: string) => p.onCategoryChange(v === EMPTY_CAT ? "" : v);
  const onEx = onVal(p.onExcerptChange);
  const onPub = onVal(p.onPublishedAtChange);
  const onImg = onVal(p.onFeaturedImageChange);
  const authorVal = p.author ? `${p.author.kind}:${p.author.id}` : NO_AUTHOR;
  const pub = p.publishedAtLocal;
  const img = p.featuredImage;

  return (
    <>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <label htmlFor="excerpt" className={LBL_CLS}>
            {optLabel("摘要", "可选，留空则自动生成")}
          </label>
          {p.postSlug && aiBtn(gen, "AI 生成", "生成中...", onGenerate)}
        </div>
        <Textarea id="excerpt" value={p.excerpt} onChange={onEx} rows={3} placeholder={EX_PH} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {selectField("status", "状态", p.status, onStatus, STATUS_OPTS)}
        {selectField("category", "分类", p.categoryId || EMPTY_CAT, onCat, catOpts)}
      </div>
      {selectField("author", "作者", authorVal, onAuthor, authorOpts)}
      <Field htmlFor="published_at" label={optLabel("发布日期", "留空则首次发布时自动设置")}>
        <input
          id="published_at"
          type="datetime-local"
          value={pub}
          onChange={onPub}
          className={DATE_CLS}
        />
      </Field>
      <div className="space-y-2">
        <span className={`block ${LBL_CLS}`}>标签</span>
        <div className="flex flex-wrap gap-2">
          {p.tags.map((t) => {
            const cls = `${TAG_CLS} ${p.selectedTags.includes(t.id) ? TAG_ON : TAG_OFF}`;
            return (
              <button key={t.id} type="button" onClick={() => p.onToggleTag(t.id)} className={cls}>
                {t.name}
              </button>
            );
          })}
          {p.tags.length === 0 && <p className="text-sm text-basalt-muted-foreground">暂无标签</p>}
        </div>
      </div>
      <Field htmlFor="featured_image" label={optLabel("封面图片 URL", "可选")}>
        <Input
          id="featured_image"
          type="url"
          value={img}
          onChange={onImg}
          placeholder="https://..."
        />
      </Field>
    </>
  );
}

export function PostReferenceFields(p: {
  state: ReferenceState;
  hasFetched: boolean;
  onChange: (next: ReferenceState) => void;
  onHasFetchedChange: (next: boolean) => void;
}) {
  const { state: s, hasFetched } = p;
  const [busy, setBusy] = useState<"unfurl" | "enhance" | null>(null);
  const [bodyText, setBodyText] = useState("");
  const patch = (next: Partial<ReferenceState>) => p.onChange({ ...s, ...next });
  const set = (k: keyof ReferenceState) => onVal((v) => patch({ [k]: v }));

  const onUnfurl = async () => {
    const url = s.url.trim();
    if (!url) return;
    setBusy("unfurl");
    const d = await postJson<UnfurlRes>("/api/unfurl", { url });
    setBusy(null);
    if (!d) return;
    const { title = "", description = "", image = "", bodyText: text = "" } = d;
    p.onChange({ url: s.url, title, description, image });
    setBodyText(text);
    p.onHasFetchedChange(true);
  };
  const onEnhance = async () => {
    setBusy("enhance");
    const payload = { title: s.title, description: s.description, bodyText };
    const d = await postJson<Partial<ReferenceState>>("/api/unfurl/enhance", payload);
    setBusy(null);
    if (d) patch({ title: d.title || s.title, description: d.description || s.description });
  };
  const clear = () => {
    p.onChange({ url: "", title: "", description: "", image: "" });
    setBodyText("");
    p.onHasFetchedChange(false);
  };

  const unfurlDisabled = busy === "unfurl" || !s.url.trim();
  const unfurlLabel = busy === "unfurl" ? "获取中..." : hasFetched ? "重新获取" : "获取";
  const imgAlt = s.title || "Reference";
  const onDesc = set("description");
  const desc = s.description;
  const onUrl = set("url");
  const fetchedPanel = hasFetched && (
    <div className="space-y-2 rounded-widget border border-basalt-border p-3">
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor="reference-title" className={MUTED_XS}>
            标题
          </label>
          {aiBtn(busy === "enhance", "AI 翻译", "翻译中...", onEnhance)}
        </div>
        <Input id="reference-title" value={s.title} onChange={set("title")} className={PAD} />
      </div>
      <div className="space-y-1">
        <label htmlFor="reference-description" className={MUTED_XS}>
          描述
        </label>
        <Textarea
          id="reference-description"
          value={desc}
          onChange={onDesc}
          rows={2}
          className={PAD}
        />
      </div>
      {s.image && (
        <div className="space-y-1">
          <span className={`block ${MUTED_XS}`}>图片</span>
          <img src={s.image} alt={imgAlt} className="h-20 w-auto rounded object-cover" />
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-2">
      <label htmlFor="reference-url" className={LBL_CLS}>
        {optLabel("引用链接", "可选")}
      </label>
      <div className="flex gap-2">
        <Input
          id="reference-url"
          type="url"
          value={s.url}
          onChange={onUrl}
          className="flex-1"
          placeholder={URL_PH}
        />
        <Button variant="outline" onClick={onUnfurl} disabled={unfurlDisabled}>
          {unfurlLabel}
        </Button>
        {(s.url || hasFetched) && (
          <Button variant="outline" className="text-basalt-destructive" onClick={clear}>
            清除
          </Button>
        )}
      </div>
      {fetchedPanel}
    </div>
  );
}
