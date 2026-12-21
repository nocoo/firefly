"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@nocoo/basalt/components/button";
import { ConfirmDialog, useConfirm } from "@nocoo/basalt/components/confirm-dialog";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { toast } from "@nocoo/basalt/components/toast";
import { slugify } from "@/models/post";
import type { AiAgent, Category, Human, PostStatus, PostWithAgent, Tag } from "@/models/types";
import { MarkdownPreview } from "./markdown-preview";
import { AdminPageHeader } from "./page-header";
import {
  PostContentEditor,
  type PostContentEditorHandle,
  type UploadResult,
} from "./post-form-content-editor";
import { PostMetaFields, PostReferenceFields, type ReferenceState } from "./post-form-fields";
import {
  type AuthorSelection,
  type PostFormField,
  buildSubmitBody,
  epochToDatetimeLocal,
  inferErrorField,
} from "./post-form-helpers";

interface PostFormProps {
  post?: PostWithAgent & { tagIds: string[] };
  categories: Category[];
  tags: Tag[];
  humans: Human[];
  agents: AiAgent[];
  defaultHumanId: string | null;
}

export function PostForm({
  post,
  categories,
  tags,
  humans,
  agents,
  defaultHumanId,
}: PostFormProps) {
  const router = useRouter();
  const isEditing = Boolean(post);
  const { confirm, dialogProps } = useConfirm();

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: PostFormField; message: string } | null>(
    null,
  );
  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [content, setContent] = useState(post?.content ?? "");
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [status, setStatus] = useState<PostStatus>(post?.status ?? "draft");
  const [categoryId, setCategoryId] = useState(post?.category_id ?? "");
  const [selectedTags, setSelectedTags] = useState<string[]>(post?.tagIds ?? []);
  const [featuredImage, setFeaturedImage] = useState(post?.featured_image ?? "");
  const [publishedAtLocal, setPublishedAtLocal] = useState(() =>
    epochToDatetimeLocal(post?.published_at),
  );
  const [author, setAuthor] = useState<AuthorSelection | null>(() =>
    post?.ai_agent_id
      ? { kind: "agent", id: post.ai_agent_id }
      : post?.human_id
        ? { kind: "human", id: post.human_id }
        : defaultHumanId
          ? { kind: "human", id: defaultHumanId }
          : null,
  );
  const [reference, setReference] = useState<ReferenceState>({
    url: post?.reference_url ?? "",
    title: post?.reference_title ?? "",
    description: post?.reference_description ?? "",
    image: post?.reference_image ?? "",
  });
  const [hasFetched, setHasFetched] = useState(
    Boolean(post?.reference_title || post?.reference_description),
  );
  const [uploadedMedia, setUploadedMedia] = useState<UploadResult[]>([]);

  const titleRef = useRef<HTMLInputElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<PostContentEditorHandle>(null);

  useEffect(() => {
    if (!post?.id) return;
    let cancelled = false;
    fetch(`/api/media?post_id=${post.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.media) return;
        const preloaded: UploadResult[] = data.media.map(
          ({ id, url, filename }: { id: string; url: string; filename: string }) => ({
            id,
            url,
            filename,
          }),
        );
        setUploadedMedia((prev) => {
          const ids = new Set(prev.map((r) => r.id));
          return [...prev, ...preloaded.filter((r) => !ids.has(r.id))];
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [post?.id]);

  const focusField = (field: PostFormField) => {
    if (field === "content") return contentRef.current?.focusVisible();
    const el = field === "title" ? titleRef.current : slugRef.current;
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  };

  const handleDelete = () => {
    if (!post) return;
    void confirm({
      title: `确认删除「${title}」？此操作不可撤销。`,
      description: "",
      confirmLabel: "删除",
      cancelLabel: "取消",
      variant: "destructive",
      onConfirm: async () => {
        setSaving(true);
        try {
          const res = await fetch(`/api/posts/${post.slug}`, { method: "DELETE" });
          if (!res.ok) throw new Error((await res.json()).error ?? "删除文章失败");
          router.push("/admin/posts");
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "删除失败");
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFieldError(null);
    try {
      const body = buildSubmitBody({
        isEditing,
        title,
        slug,
        content,
        excerpt,
        status,
        categoryId,
        featuredImage,
        selectedTags,
        publishedAtLocal,
        reference,
        author,
      });
      const res = await fetch(isEditing && post ? `/api/posts/${post.slug}` : "/api/posts", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const message = ((await res.json()) as { error?: string }).error ?? "保存文章失败";
        const field = inferErrorField(message);
        if (field) {
          setFieldError({ field, message });
          toast.danger(message);
          setTimeout(() => focusField(field), 0);
        } else {
          setError(message);
        }
        setSaving(false);
        return;
      }

      if (!isEditing && uploadedMedia.length > 0) {
        const { id: newPostId } = (await res.json()) as { id?: string };
        if (newPostId) {
          try {
            const assoc = await fetch("/api/media/associate", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mediaIds: uploadedMedia.map((r) => r.id), postId: newPostId }),
            });
            if (!assoc.ok) toast.danger("文章已保存，但未能关联上传的图片。可从媒体库手动关联。");
          } catch {
            toast.danger("文章已保存，但未能关联上传的图片。可从媒体库手动关联。");
          }
        }
      }

      router.push("/admin/posts");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isEditing ? "编辑文章" : "新建文章"}
        description={
          isEditing
            ? "更新文章内容、发布信息、分类标签与作者设置。"
            : "撰写文章并设置发布信息、分类标签与作者。"
        }
        backHref="/admin/posts"
        backLabel="返回文章"
      />
      <div className="flex gap-6">
        <form onSubmit={handleSubmit} className="w-full space-y-6 lg:w-1/2 lg:min-w-0">
          {error && (
            <div className="rounded-widget border border-basalt-destructive/50 bg-basalt-destructive/10 px-4 py-3 text-sm text-basalt-destructive">
              {error}
            </div>
          )}
          <Field
            htmlFor="title"
            label="标题"
            error={fieldError?.field === "title" ? fieldError.message : null}
          >
            <Input
              id="title"
              ref={titleRef}
              type="text"
              value={title}
              onChange={(e) => {
                const v = e.target.value;
                setTitle(v);
                if (!isEditing && slug === slugify(title)) setSlug(slugify(v));
              }}
              required
              placeholder="文章标题"
            />
          </Field>
          <Field
            htmlFor="slug"
            label="别名"
            error={fieldError?.field === "slug" ? fieldError.message : null}
          >
            <Input
              id="slug"
              ref={slugRef}
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              required
              placeholder="url-slug"
            />
          </Field>
          <PostContentEditor
            ref={contentRef}
            content={content}
            onContentChange={setContent}
            uploadedMedia={uploadedMedia}
            onUploadedMediaChange={setUploadedMedia}
            error={fieldError?.field === "content" ? fieldError.message : null}
            {...(post?.id ? { postId: post.id } : {})}
          />
          <PostMetaFields
            excerpt={excerpt}
            onExcerptChange={setExcerpt}
            {...(isEditing && post ? { postSlug: post.slug } : {})}
            status={status}
            onStatusChange={setStatus}
            categoryId={categoryId}
            onCategoryChange={setCategoryId}
            categories={categories}
            author={author}
            onAuthorChange={setAuthor}
            humans={humans}
            agents={agents}
            publishedAtLocal={publishedAtLocal}
            onPublishedAtChange={setPublishedAtLocal}
            tags={tags}
            selectedTags={selectedTags}
            onToggleTag={(id) =>
              setSelectedTags((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
              )
            }
            featuredImage={featuredImage}
            onFeaturedImageChange={setFeaturedImage}
          />
          <PostReferenceFields
            state={reference}
            hasFetched={hasFetched}
            onChange={setReference}
            onHasFetchedChange={setHasFetched}
          />
          <div className="flex items-center gap-3 border-t border-basalt-border pt-4">
            <Button type="submit" disabled={saving} loading={saving}>
              {saving ? "保存中..." : isEditing ? "更新文章" : "创建文章"}
            </Button>
            <Button variant="outline" onClick={() => router.push("/admin/posts")}>
              取消
            </Button>
            {isEditing && (
              <Button
                variant="destructive"
                className="ml-auto"
                onClick={handleDelete}
                disabled={saving}
              >
                删除文章
              </Button>
            )}
          </div>
          <ConfirmDialog {...dialogProps} />
        </form>

        <div className="sticky top-0 hidden h-[calc(100vh-var(--header-height)-12px-40px)] w-1/2 min-w-0 overflow-y-auto rounded-widget border border-basalt-border lg:block">
          <MarkdownPreview
            title={title}
            excerpt={excerpt}
            content={content}
            featuredImage={featuredImage}
            referenceUrl={reference.url}
            referenceTitle={reference.title}
            referenceDescription={reference.description}
            referenceImage={reference.image}
          />
        </div>
      </div>
    </div>
  );
}
