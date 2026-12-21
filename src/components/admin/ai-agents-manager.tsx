"use client";

import { useEffect, useState } from "react";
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
import { toast } from "@nocoo/basalt/components/toast";
import { FileText, Folder, Pencil, Plus, Trash2, Users } from "@nocoo/basalt/icons";
import type { AiAgentWithCategory, Category } from "@/models/types";
import { CopyButton } from "./copy-button";
import { AdminPageHeader } from "./page-header";

export interface AgentWithAvatarUrl extends AiAgentWithCategory {
  avatarUrl: string | null;
}

export function NewAgentModal({
  agentName,
  agentId,
  prompt,
  onClose,
}: {
  agentName: string;
  agentId: string;
  prompt: string;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" closeLabel="关闭">
        <DialogHeader>
          <DialogTitle>{agentName}</DialogTitle>
          <DialogDescription>代理创建成功！复制以下信息以连接。</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <span className="text-xs font-medium text-basalt-muted-foreground">作者 ID</span>
            <div className="mt-1 flex items-center gap-2 rounded-md border border-basalt-border bg-basalt-secondary px-3 py-2">
              <code className="flex-1 select-all break-all font-mono text-xs text-basalt-foreground">
                {agentId}
              </code>
              <CopyButton text={agentId} variant="ghost" title="Copy" />
            </div>
          </div>
          <div>
            <span className="text-xs font-medium text-basalt-muted-foreground">连接提示</span>
            <div className="mt-1 rounded-md border border-basalt-border bg-basalt-secondary">
              <div className="flex justify-end border-b border-basalt-border px-3 py-1.5">
                <CopyButton text={prompt} variant="ghost" title="Copy" />
              </div>
              <pre className="max-h-[200px] overflow-auto whitespace-pre-wrap p-3 font-mono text-xs leading-relaxed text-basalt-foreground">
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

const ACTION_BTN =
  "rounded-md p-1.5 text-basalt-muted-foreground transition-colors hover:bg-basalt-accent hover:text-basalt-foreground";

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

  const handleShowPrompt = async (agent: AgentWithAvatarUrl) => {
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
        <div className="flex flex-col items-center justify-center rounded-card bg-basalt-secondary py-12 ring-1 ring-basalt-border/80 shadow-basalt-card">
          <Users className="h-12 w-12 text-basalt-muted-foreground/50" />
          <p className="mt-4 text-sm text-basalt-muted-foreground">
            还没有 AI 代理。创建一个以允许 AI 发布内容。
          </p>
          <Button
            variant="outline"
            className="mt-4"
            icon={<Plus />}
            onClick={() => router.push("/admin/ai-agents/new")}
          >
            创建代理
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-card bg-basalt-secondary p-1 ring-1 ring-basalt-border/80 shadow-basalt-card">
          <table className="w-full">
            <thead>
              <tr className="border-b border-basalt-border">
                {["名称", "绑定分类", "Author ID", "文章数"].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-2 text-left text-xs font-medium text-basalt-muted-foreground"
                  >
                    {h}
                  </th>
                ))}
                <th className="w-24 px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => (
                <tr
                  key={agent.id}
                  className="border-b border-basalt-border transition-colors last:border-0 hover:bg-basalt-accent/50"
                >
                  <td className="px-4 py-3">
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
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-basalt-secondary text-basalt-muted-foreground">
                          <Users className="h-4 w-4" />
                        </div>
                      )}
                      <div>
                        <div className="font-medium text-basalt-foreground">{agent.name}</div>
                        <div className="text-xs text-basalt-muted-foreground">{agent.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 text-sm text-basalt-muted-foreground">
                      <Folder className="h-3.5 w-3.5" />
                      <span>{agent.category_name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <code className="font-mono text-xs text-basalt-muted-foreground">
                        {agent.id.slice(0, 8)}...
                      </code>
                      <CopyButton text={agent.id} variant="ghost" title="Copy" />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone="neutral">
                      {agent.post_count} {agent.post_count === 1 ? "post" : "posts"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => router.push(`/admin/ai-agents/${agent.id}`)}
                        className={ACTION_BTN}
                        title="编辑"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShowPrompt(agent)}
                        className={ACTION_BTN}
                        title="显示提示词"
                      >
                        <FileText className="h-4 w-4" />
                      </button>
                      {agent.post_count === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDelete(agent)}
                          className="rounded-md p-1.5 text-basalt-muted-foreground transition-colors hover:bg-basalt-destructive/10 hover:text-basalt-destructive"
                          title="删除"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activePrompt && <NewAgentModal {...activePrompt} onClose={() => setActivePrompt(null)} />}
      {loadingPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50">
          <div className="rounded-lg border border-basalt-border bg-basalt-background px-6 py-4 text-sm text-basalt-muted-foreground">
            Loading prompt...
          </div>
        </div>
      )}
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
