"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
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
import { Spinner } from "@nocoo/basalt/components/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@nocoo/basalt/components/table";
import { toast } from "@nocoo/basalt/components/toast";
import { FileText, Folder, Pencil, Plus, Trash2, Users } from "@nocoo/basalt/icons";
import type { AiAgentWithCategory, Category } from "@/models/types";
import { CopyButton } from "./copy-button";
import { AdminPageHeader } from "./page-header";

export interface AgentWithAvatarUrl extends AiAgentWithCategory {
  avatarUrl: string | null;
}

export function NewAgentModal({
  open = true,
  agentName,
  agentId,
  prompt,
  onClose,
  returnFocusRef,
}: {
  open?: boolean;
  agentName: string;
  agentId: string;
  prompt: string;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        size="lg"
        closeLabel="关闭"
        onCloseAutoFocus={(event) => {
          if (returnFocusRef?.current) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{agentName}</DialogTitle>
          <DialogDescription>代理创建成功！复制以下信息以连接。</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <span className="text-xs font-medium text-basalt-muted-foreground">作者 ID</span>
            <div className="mt-1 flex items-center gap-2 rounded-basalt-md border border-basalt-border bg-basalt-secondary px-3 py-2">
              <code className="flex-1 select-all break-all font-mono text-xs text-basalt-foreground">
                {agentId}
              </code>
              <CopyButton text={agentId} variant="ghost" title="Copy" />
            </div>
          </div>
          <div>
            <span className="text-xs font-medium text-basalt-muted-foreground">连接提示</span>
            <div className="mt-1 rounded-basalt-md border border-basalt-border bg-basalt-secondary">
              <div className="flex justify-end border-b border-basalt-border px-3 py-2">
                <CopyButton text={prompt} variant="ghost" title="Copy" />
              </div>
              <pre className="max-h-52 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs leading-relaxed text-basalt-foreground">
                {prompt}
              </pre>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>完成</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

async function fetchAgentPrompt(agent: AgentWithAvatarUrl, mcpUrl: string) {
  const fallback = `Author ID: ${agent.id}\n\nMCP URL: ${mcpUrl}`;
  try {
    const data = await (await fetch(`/api/admin/ai-agents/${agent.id}/prompt`)).json();
    return {
      agentName: agent.name,
      agentId: agent.id,
      prompt: (data.prompt as string) ?? fallback,
    };
  } catch {
    return { agentName: agent.name, agentId: agent.id, prompt: fallback };
  }
}

export function AiAgentsManager({
  agents: initialAgents,
  categories: _categories,
  mcpUrl,
}: {
  agents: AgentWithAvatarUrl[];
  categories: Category[];
  mcpUrl: string;
}) {
  const router = useRouter();
  const { confirm, dialogProps } = useConfirm();
  const [agents, setAgents] = useState(initialAgents);
  const [activePrompt, setActivePrompt] = useState<{
    agentName: string;
    agentId: string;
    prompt: string;
  } | null>(null);
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const promptTriggerRef = useRef<HTMLButtonElement | null>(null);

  const handleShowPrompt = async (agent: AgentWithAvatarUrl, trigger?: HTMLButtonElement) => {
    promptTriggerRef.current = trigger ?? null;
    setLoadingPrompt(true);
    try {
      setActivePrompt(await fetchAgentPrompt(agent, mcpUrl));
    } finally {
      setLoadingPrompt(false);
    }
  };

  const handleDelete = (agent: AgentWithAvatarUrl) => {
    void confirm({
      title: "删除代理",
      description: `确定删除「${agent.name}」吗？此操作不可撤销。`,
      confirmLabel: "删除",
      cancelLabel: "取消",
      variant: "destructive",
      onConfirm: async () => {
        const res = await fetch(`/api/admin/ai-agents/${agent.id}`, { method: "DELETE" });
        if (!res.ok) return void toast.danger("删除代理失败");
        setAgents((prev) => prev.filter((a) => a.id !== agent.id));
        toast.success("代理已删除");
      },
    });
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    const newId = url.searchParams.get("new");
    if (!newId) return;
    const agent = agents.find((a) => a.id === newId);
    if (agent) void fetchAgentPrompt(agent, mcpUrl).then(setActivePrompt);
    url.searchParams.delete("new");
    window.history.replaceState({}, "", url.pathname);
  }, [agents, mcpUrl]);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="AI 代理"
        description="管理可发布内容的 AI 代理"
        backHref="/admin"
        backLabel="返回管理"
        actions={
          <Button icon={<Plus />} onClick={() => router.push("/admin/ai-agents/new")}>
            创建代理
          </Button>
        }
      />

      {agents.length === 0 ? (
        <LayerCard>
          <LayerCard.Empty
            icon={<Users />}
            title="还没有 AI 代理"
            description="创建一个以允许 AI 发布内容。"
            action={
              <Button
                variant="outline"
                icon={<Plus />}
                onClick={() => router.push("/admin/ai-agents/new")}
              >
                创建代理
              </Button>
            }
          />
        </LayerCard>
      ) : (
        <LayerCard padding="none">
          <div className="overflow-x-auto" data-basalt-table-container="" data-edge="attached">
            <Table>
              <TableHeader>
                <TableRow>
                  {["名称", "绑定分类", "Author ID", "文章数"].map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                  <TableHead className="w-24" textAlign="end" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {agents.map((agent) => (
                  <TableRow key={agent.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {agent.avatarUrl ? (
                          <Image
                            src={agent.avatarUrl}
                            alt={agent.name}
                            width={32}
                            height={32}
                            className="rounded-full"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-basalt-well text-basalt-muted-foreground">
                            <Users className="h-4 w-4" />
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-basalt-foreground">{agent.name}</div>
                          <div className="text-xs text-basalt-muted-foreground">{agent.slug}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2 text-sm text-basalt-muted-foreground">
                        <Folder className="h-3.5 w-3.5" />
                        <span>{agent.category_name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <code className="font-mono text-xs text-basalt-muted-foreground">
                          {agent.id.slice(0, 8)}...
                        </code>
                        <CopyButton text={agent.id} variant="ghost" title="Copy" />
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge tone="neutral">
                        {agent.post_count} {agent.post_count === 1 ? "post" : "posts"}
                      </Badge>
                    </TableCell>
                    <TableCell textAlign="end">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => router.push(`/admin/ai-agents/${agent.id}`)}
                          aria-label="编辑"
                          title="编辑"
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={(event) => void handleShowPrompt(agent, event.currentTarget)}
                          aria-label="显示提示词"
                          title="显示提示词"
                        >
                          <FileText aria-hidden="true" />
                        </Button>
                        {agent.post_count === 0 && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => handleDelete(agent)}
                            aria-label="删除"
                            title="删除"
                          >
                            <Trash2 className="text-basalt-danger" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </LayerCard>
      )}

      <NewAgentModal
        open={Boolean(activePrompt)}
        agentName={activePrompt?.agentName ?? ""}
        agentId={activePrompt?.agentId ?? ""}
        prompt={activePrompt?.prompt ?? ""}
        onClose={() => setActivePrompt(null)}
        returnFocusRef={promptTriggerRef}
      />
      <Dialog open={loadingPrompt}>
        <DialogContent size="sm" showCloseButton={false} aria-describedby={undefined}>
          <DialogTitle className="sr-only">加载提示词</DialogTitle>
          <div className="flex items-center justify-center gap-3 py-4 text-sm text-basalt-muted-foreground">
            <Spinner />
            <span>Loading prompt...</span>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
