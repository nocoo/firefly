"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@nocoo/basalt/components/badge";
import { Button } from "@nocoo/basalt/components/button";
import { ConfirmDialog, useConfirm } from "@nocoo/basalt/components/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@nocoo/basalt/components/dialog";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@nocoo/basalt/components/table";
import { toast } from "@nocoo/basalt/components/toast";
import { Hash, Pencil, Plus, Star, Trash2, User } from "@nocoo/basalt/icons";
import { buildAuthorProfileBrief, profileLookupPath } from "@/lib/author-profile-brief";
import type { HumanWithMeta } from "@/models/types";
import { CopyButton } from "./copy-button";
import { AdminPageHeader } from "./page-header";

export interface HumanWithAvatarUrl extends HumanWithMeta {
  avatarUrl: string | null;
  emailHash: string | null;
}

async function fetchProfileTrial(hash: string) {
  const res = await fetch(profileLookupPath(hash));
  return { status: res.status, body: (await res.json().catch(() => null)) as unknown };
}

function ProfileLookupBody({ author, siteUrl }: { author: HumanWithAvatarUrl; siteUrl: string }) {
  const [trial, setTrial] = useState<{ status: number; body: unknown } | null>(null);
  const [trying, setTrying] = useState(false);
  const [tryError, setTryError] = useState<string | null>(null);
  const brief = buildAuthorProfileBrief({
    name: author.name,
    email: author.email,
    hash: author.emailHash,
    profilePublic: author.profile_public === 1,
    siteUrl,
  });

  const runTrial = async (hash: string) => {
    setTrying(true);
    setTryError(null);
    try {
      setTrial(await fetchProfileTrial(hash));
    } catch (e) {
      setTrial(null);
      setTryError(e instanceof Error ? e.message : "请求失败");
    } finally {
      setTrying(false);
    }
  };

  useEffect(() => {
    if (!author.emailHash) return;
    let cancelled = false;
    setTrying(true);
    setTryError(null);
    void fetchProfileTrial(author.emailHash)
      .then((res) => !cancelled && setTrial(res))
      .catch((e: unknown) => {
        if (!cancelled) {
          setTrial(null);
          setTryError(e instanceof Error ? e.message : "请求失败");
        }
      })
      .finally(() => !cancelled && setTrying(false));
    return () => {
      cancelled = true;
    };
  }, [author.emailHash]);

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-basalt-muted-foreground">说明</span>
          <CopyButton text={brief} variant="ghost" title="Copy" />
        </div>
        <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap rounded-basalt-md border border-basalt-border bg-basalt-secondary p-3 font-mono text-xs leading-relaxed text-basalt-foreground">
          {brief}
        </pre>
      </div>
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-basalt-muted-foreground">测试调用</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => author.emailHash && void runTrial(author.emailHash)}
            disabled={!author.emailHash || trying}
          >
            {trying ? "请求中…" : trial ? "再试一次" : "尝试请求"}
          </Button>
          {!author.emailHash && (
            <span className="text-xs text-basalt-muted-foreground">先给这位作者填邮箱才能试。</span>
          )}
          {author.emailHash && author.profile_public !== 1 && (
            <span className="text-xs text-basalt-muted-foreground">未公开时会返回空结果。</span>
          )}
        </div>
        {tryError && <p className="text-sm text-basalt-danger">{tryError}</p>}
        {trial && (
          <div className="rounded-basalt-md border border-basalt-border bg-basalt-secondary">
            <div className="flex items-center justify-between border-b border-basalt-border px-3 py-2">
              <span className="text-xs font-medium text-basalt-muted-foreground">
                HTTP {trial.status}
              </span>
              <CopyButton text={JSON.stringify(trial.body, null, 2)} variant="ghost" title="Copy" />
            </div>
            <pre className="max-h-52 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs leading-relaxed text-basalt-foreground">
              {JSON.stringify(trial.body, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

function ProfileLookupDialog({
  author,
  siteUrl,
  onClose,
  returnFocusRef,
}: {
  author: HumanWithAvatarUrl | null;
  siteUrl: string;
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLButtonElement | null>;
}) {
  return (
    <Dialog open={Boolean(author)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="xl"
        closeLabel="关闭"
        onCloseAutoFocus={(event) => {
          if (returnFocusRef.current) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>公开资料查询</DialogTitle>
          <DialogDescription>用邮箱的 SHA-256 调用接口，换取公开姓名和头像。</DialogDescription>
        </DialogHeader>
        {author && <ProfileLookupBody key={author.id} author={author} siteUrl={siteUrl} />}
        <DialogFooter>
          <Button onClick={onClose}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AuthorsManager({
  authors: initialAuthors,
  siteUrl,
}: {
  authors: HumanWithAvatarUrl[];
  siteUrl: string;
}) {
  const router = useRouter();
  const { confirm, dialogProps } = useConfirm();
  const [authors, setAuthors] = useState(initialAuthors);
  const [lookupAuthor, setLookupAuthor] = useState<HumanWithAvatarUrl | null>(null);
  const lookupTriggerRef = useRef<HTMLButtonElement | null>(null);

  const handleSetDefault = async (author: HumanWithAvatarUrl) => {
    try {
      const res = await fetch(`/api/admin/authors/${author.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_default: true }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "设为默认失败");
      setAuthors((prev) => prev.map((a) => ({ ...a, is_default: a.id === author.id ? 1 : 0 })));
      toast.success("已设为默认作者");
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : "设为默认失败");
    }
  };

  const handleDelete = (author: HumanWithAvatarUrl) => {
    void confirm({
      title: "删除作者",
      description: `确定删除「${author.name}」？有文章或默认作者不能删除。`,
      confirmLabel: "删除",
      cancelLabel: "取消",
      variant: "destructive",
      onConfirm: async () => {
        const res = await fetch(`/api/admin/authors/${author.id}`, { method: "DELETE" });
        if (!res.ok) return void toast.danger((await res.json()).error ?? "删除失败");
        setAuthors((prev) => prev.filter((item) => item.id !== author.id));
        toast.success("作者已删除");
      },
    });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="作者"
        description={`管理人类作者，共 ${authors.length} 位。AI 代理仍在「AI 代理」页维护。`}
        backHref="/admin"
        backLabel="返回管理"
        actions={
          <Button icon={<Plus />} onClick={() => router.push("/admin/authors/new")}>
            创建作者
          </Button>
        }
      />

      <LayerCard padding="none">
        <div className="overflow-x-auto" data-basalt-table-container="" data-edge="attached">
          <Table>
            <TableHeader>
              <TableRow>
                {["作者", "标识", "邮箱", "公开", "文章"].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
                <TableHead className="w-32" textAlign="end" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {authors.map((author) => (
                <TableRow key={author.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {author.avatarUrl ? (
                        <img
                          src={author.avatarUrl}
                          alt=""
                          className="h-8 w-8 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-basalt-well text-basalt-muted-foreground">
                          <User className="h-4 w-4" />
                        </span>
                      )}
                      <div className="flex items-center gap-2 font-medium text-basalt-foreground">
                        {author.name}
                        {author.is_default === 1 && (
                          <Badge tone="info">
                            <Star className="h-3 w-3" />
                            默认
                          </Badge>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-basalt-muted-foreground">
                    {author.slug}
                  </TableCell>
                  <TableCell className="text-basalt-muted-foreground">
                    {author.email ?? "—"}
                  </TableCell>
                  <TableCell className="text-basalt-muted-foreground">
                    {author.profile_public === 1 ? "是" : "否"}
                  </TableCell>
                  <TableCell className="tabular-nums text-basalt-muted-foreground">
                    {author.post_count}
                  </TableCell>
                  <TableCell textAlign="end">
                    <div className="flex items-center justify-end gap-1">
                      {author.is_default !== 1 && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => void handleSetDefault(author)}
                          aria-label="设为默认"
                          title="设为默认"
                        >
                          <Star aria-hidden="true" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={(event) => {
                          lookupTriggerRef.current = event.currentTarget;
                          setLookupAuthor(author);
                        }}
                        aria-label="公开资料查询"
                        title="公开资料查询"
                      >
                        <Hash aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => router.push(`/admin/authors/${author.id}`)}
                        aria-label="编辑"
                        title="编辑"
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDelete(author)}
                        aria-label="删除"
                        title="删除"
                      >
                        <Trash2 className="text-basalt-danger" aria-hidden="true" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </LayerCard>

      <ProfileLookupDialog
        author={lookupAuthor}
        siteUrl={siteUrl}
        onClose={() => setLookupAuthor(null)}
        returnFocusRef={lookupTriggerRef}
      />
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
