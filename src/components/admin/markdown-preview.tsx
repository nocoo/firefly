"use client";

import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { Button } from "@nocoo/basalt/components/button";
import { SegmentControl } from "@nocoo/basalt/components/segment-control";
import { toast } from "@nocoo/basalt/components/toast";
import { Check, Copy, Globe, Monitor, Moon, Share2, Smartphone, Sun } from "@nocoo/basalt/icons";
import { useTheme } from "next-themes";
import { ArticleBody } from "@/components/blog/article-body";
import { ReferenceCard } from "@/components/blog/reference-card";
import { renderPostExport } from "@/lib/post-export";
import { copyHtmlToClipboard, stripImagesFromHtml } from "@/lib/wechat/clipboard";
import { buildWeChatStructure } from "@/lib/wechat/formatter";
import { WECHAT_THEME_CSS } from "@/lib/wechat/theme";
import { renderMarkdown } from "@/models/markdown";

export type DeviceMode = "desktop" | "mobile";
export type PlatformMode = "web" | "wechat";

interface MarkdownPreviewProps {
  title?: string;
  excerpt?: string;
  content: string;
  featuredImage?: string;
  referenceUrl?: string;
  referenceTitle?: string;
  referenceDescription?: string;
  referenceImage?: string;
}

const opt = (value: string, Icon: React.ElementType, text: string) => ({
  value,
  label: (
    <span className="inline-flex items-center gap-1">
      <Icon className="h-3.5 w-3.5" />
      {text}
    </span>
  ),
});

const DEVICE_OPTIONS = [opt("desktop", Monitor, "桌面"), opt("mobile", Smartphone, "移动")];
const PLATFORM_OPTIONS = [opt("web", Globe, "网站"), opt("wechat", Share2, "公众号")];

export function MarkdownPreview(props: MarkdownPreviewProps) {
  const {
    title,
    excerpt,
    content,
    featuredImage,
    referenceUrl,
    referenceTitle,
    referenceDescription,
    referenceImage,
  } = props;
  const { resolvedTheme } = useTheme();
  const [previewDark, setPreviewDark] = useState(resolvedTheme === "dark");
  const [deviceMode, setDeviceMode] = useState<DeviceMode>("desktop");
  const [platformMode, setPlatformMode] = useState<PlatformMode>("web");
  const [copiedKey, setCopiedKey] = useState<PlatformMode | null>(null);

  const html = useMemo(() => (content ? renderMarkdown(content) : ""), [content]);
  const deferredHtml = useDeferredValue(html);
  const deferredTitle = useDeferredValue(title);
  const deferredExcerpt = useDeferredValue(excerpt);

  const wechatPreviewHtml = useMemo(() => {
    if (platformMode !== "wechat") return "";
    const structured = buildWeChatStructure(deferredHtml, {
      title: deferredTitle,
      excerpt: deferredExcerpt,
      featuredImage,
      referenceUrl,
      referenceTitle,
      referenceDescription,
      referenceImage,
    });
    return `<section id="bm-md">${structured}</section>`;
  }, [
    platformMode,
    deferredHtml,
    deferredTitle,
    deferredExcerpt,
    featuredImage,
    referenceUrl,
    referenceTitle,
    referenceDescription,
    referenceImage,
  ]);

  const handleCopy = useCallback(async () => {
    const isWechat = platformMode === "wechat";
    if (!isWechat && !html) return;
    const payload = isWechat
      ? renderPostExport(
          {
            content,
            title: title ?? "",
            excerpt: excerpt ?? null,
            featured_image: featuredImage ?? null,
            reference_url: referenceUrl ?? null,
            reference_title: referenceTitle ?? null,
            reference_description: referenceDescription ?? null,
            reference_image: referenceImage ?? null,
          },
          "wechat",
        ).html
      : stripImagesFromHtml(html);

    if (await copyHtmlToClipboard(payload)) {
      setCopiedKey(platformMode);
      toast.success(
        isWechat
          ? "已复制微信公众号格式到剪贴板，可直接在微信编辑器粘贴"
          : "已复制正文内容（不含标题、摘要及图片）",
      );
      setTimeout(() => setCopiedKey((curr) => (curr === platformMode ? null : curr)), 2000);
    } else {
      toast.danger("复制失败，请重试");
    }
  }, [
    platformMode,
    html,
    content,
    title,
    excerpt,
    featuredImage,
    referenceUrl,
    referenceTitle,
    referenceDescription,
    referenceImage,
  ]);

  const wechatEmpty = !content?.trim() && !featuredImage?.trim() && !referenceUrl?.trim();
  const isWechat = platformMode === "wechat";
  const isCurrentEmpty = isWechat ? wechatEmpty : !title?.trim() && !excerpt?.trim() && wechatEmpty;
  const isCopied = copiedKey === platformMode;

  return (
    <div className="flex h-full flex-col bg-basalt-muted/20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-basalt-border bg-basalt-card px-3 py-2 text-sm">
        <div className="flex items-center gap-1.5">
          <SegmentControl
            aria-label="预览设备"
            value={deviceMode}
            onValueChange={(v) => setDeviceMode(v as DeviceMode)}
            options={DEVICE_OPTIONS}
          />
          <SegmentControl
            aria-label="预览平台"
            value={platformMode}
            onValueChange={(v) => setPlatformMode(v as PlatformMode)}
            options={PLATFORM_OPTIONS}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={isWechat ? "secondary" : "outline"}
            onClick={() => void handleCopy()}
            disabled={isWechat ? wechatEmpty : !content?.trim()}
            title={
              isWechat
                ? "复制微信公众号排版到剪贴板（不含标题与摘要，含图片）"
                : "复制正文内容（不含标题、摘要及图片）"
            }
          >
            {isCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {isWechat
              ? isCopied
                ? "已复制"
                : "复制公众号格式"
              : isCopied
                ? "已复制正文"
                : "复制正文"}
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            onClick={() => setPreviewDark((d) => !d)}
            aria-label={previewDark ? "切换为浅色" : "切换为深色"}
            title={previewDark ? "切换为浅色" : "切换为深色"}
          >
            {previewDark ? (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
          </Button>
        </div>
      </div>

      <div className="flex flex-1 justify-center overflow-y-auto p-4">
        {isCurrentEmpty ? (
          <div className="flex h-full items-center justify-center self-center">
            <p className="text-sm text-basalt-muted-foreground">开始编写以查看实时预览</p>
          </div>
        ) : (
          <div
            className={`w-full transition-all duration-200 ${
              deviceMode === "mobile"
                ? "my-auto max-w-[390px] overflow-hidden rounded-2xl border border-basalt-border shadow-lg"
                : "max-w-none"
            }`}
          >
            {!isWechat ? (
              <div
                className={`blog-preview-theme ${previewDark ? "blog-preview-dark dark" : ""} ${deviceMode === "mobile" ? "!min-h-[640px] px-5 py-6" : ""}`}
              >
                <ArticleBody
                  html={html}
                  referenceCard={
                    referenceUrl ? (
                      <ReferenceCard
                        url={referenceUrl}
                        title={referenceTitle}
                        description={referenceDescription}
                        image={referenceImage}
                      />
                    ) : undefined
                  }
                  header={
                    <>
                      {featuredImage && (
                        <div className="mb-8 overflow-hidden rounded-widget">
                          <img
                            src={featuredImage}
                            alt={title || "封面图片"}
                            className="w-full object-cover"
                          />
                        </div>
                      )}
                      {title && (
                        <h1 className="text-2xl font-bold leading-tight tracking-tight md:text-3xl">
                          {title}
                        </h1>
                      )}
                      {excerpt && (
                        <p className="mt-3 text-base leading-relaxed opacity-60">{excerpt}</p>
                      )}
                      {(title || excerpt) && content && (
                        <hr className="my-6 border-[var(--blog-separator)]" />
                      )}
                    </>
                  }
                />
              </div>
            ) : (
              <div
                className={`min-h-full rounded-widget p-4 ${previewDark ? "wechat-preview-dark" : "bg-white"} ${deviceMode === "mobile" ? "!min-h-[640px] px-4 py-5" : ""}`}
              >
                <style>{WECHAT_THEME_CSS}</style>
                <div
                  // eslint-disable-next-line react/no-danger -- WeChat preview HTML rendered from local markdown source
                  dangerouslySetInnerHTML={{ __html: wechatPreviewHtml }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
