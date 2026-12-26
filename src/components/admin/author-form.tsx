"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@nocoo/basalt/components/button";
import { Checkbox } from "@nocoo/basalt/components/checkbox";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { Label } from "@nocoo/basalt/components/label";
import { Textarea } from "@nocoo/basalt/components/textarea";
import { toast } from "@nocoo/basalt/components/toast";
import { slugify } from "@/models/post";
import type { Human } from "@/models/types";
import { AvatarUploader } from "./avatar-uploader";
import { AdminPageHeader } from "./page-header";

const toAsciiSlug = (s: string) =>
  slugify(s)
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 64);

export function AuthorForm({
  author,
  initialAvatarUrl,
}: {
  author: Human | null;
  initialAvatarUrl: string | null;
}) {
  const router = useRouter();
  const isNew = !author;

  const [name, setName] = useState(author?.name ?? "");
  const [slug, setSlug] = useState(author?.slug ?? "");
  const [description, setDescription] = useState(author?.description ?? "");
  const [email, setEmail] = useState(author?.email ?? "");
  const [profilePublic, setProfilePublic] = useState(author?.profile_public === 1);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [slugEdited, setSlugEdited] = useState(Boolean(author));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!slugEdited && !author) setSlug(toAsciiSlug(name));
  }, [name, slugEdited, author]);

  const handleSave = async () => {
    if (!name.trim()) return toast.danger("请输入名称");
    if (!slug.trim()) return toast.danger("请输入标识符");

    setSaving(true);
    try {
      const res = await fetch(isNew ? "/api/admin/authors" : `/api/admin/authors/${author.id}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim(),
          description: description.trim() || null,
          email: email.trim() || null,
          profile_public: profilePublic,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "保存失败");
      }
      toast.success(isNew ? "作者已创建" : "作者已更新");
      router.push("/admin/authors");
      router.refresh();
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : "保存失败");
      setSaving(false);
    }
  };

  return (
    <div className="max-w-xl space-y-6">
      <AdminPageHeader
        title={isNew ? "创建作者" : "编辑作者"}
        description={
          isNew ? "创建作者资料并配置公开信息与头像。" : "更新作者资料、公开信息与头像。"
        }
        backHref="/admin/authors"
        backLabel="返回作者"
      />

      {!isNew && author && (
        <AvatarUploader
          endpoint={`/api/admin/authors/${author.id}/avatar`}
          name={name}
          avatarUrl={avatarUrl}
          onAvatarChange={setAvatarUrl}
          shape="circle"
        />
      )}

      <div className="space-y-4">
        <Field label="名称">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="标识">
          <Input
            value={slug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(toAsciiSlug(e.target.value));
            }}
          />
        </Field>
        <Field label="描述">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </Field>
        <Field label="邮箱">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <div className="flex items-center gap-2">
          <Checkbox
            id="profile-public"
            checked={profilePublic}
            onCheckedChange={(checked) => setProfilePublic(checked === true)}
          />
          <Label htmlFor="profile-public">允许公开查询</Label>
        </div>
      </div>

      <div className="flex gap-3">
        <Button disabled={saving} loading={saving} onClick={handleSave}>
          {isNew ? "创建" : "保存"}
        </Button>
        <Button variant="secondary" onClick={() => router.push("/admin/authors")}>
          取消
        </Button>
      </div>
    </div>
  );
}
