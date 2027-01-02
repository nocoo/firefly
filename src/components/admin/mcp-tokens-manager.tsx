"use client";

import { type ChangeEvent, type KeyboardEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@nocoo/basalt/components/badge";
import { Banner } from "@nocoo/basalt/components/banner";
import { Button } from "@nocoo/basalt/components/button";
import { ClipboardText } from "@nocoo/basalt/components/clipboard-text";
import { Code, CodeBlock } from "@nocoo/basalt/components/code";
import { ConfirmDialog, useConfirm } from "@nocoo/basalt/components/confirm-dialog";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { SegmentControl } from "@nocoo/basalt/components/segment-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@nocoo/basalt/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@nocoo/basalt/components/table";
import { toast } from "@nocoo/basalt/components/toast";
import { Ban, KeyRound, Plus, Shield, ShieldCheck, Terminal, Trash2 } from "@nocoo/basalt/icons";
import type { McpToken, McpTokenScope } from "@/models/types";
import { AdminPageHeader } from "./page-header";

const TABS = [
  { value: "claude", label: "Claude Code" },
  { value: "cursor", label: "Cursor" },
  { value: "cli", label: "cURL" },
] as const;

const API = "/api/mcp/tokens";
const MUTED = "text-basalt-muted-foreground";
const TAB_LBL = "客户端配置";
const EMPTY_MSG = "暂无 MCP 令牌。创建一个以连接 AI Agent。";
const fmtDate = (epoch: number | null) => (epoch ? new Date(epoch * 1000).toLocaleString() : "—");
const errMsg = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

async function callApi<T = unknown>(url: string, method: string, fallback: string, body?: unknown) {
  const init: RequestInit =
    body !== undefined
      ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { method };
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? fallback);
  return data as T;
}

const scopeSelect = (
  value: McpTokenScope,
  onChange: (next: McpTokenScope) => void,
  trigger: { id?: string; size?: "sm"; "aria-label"?: string },
) => (
  <Select value={value} onValueChange={(v) => onChange(v as McpTokenScope)}>
    <SelectTrigger {...trigger}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="full">完整</SelectItem>
      <SelectItem value="author">作者</SelectItem>
    </SelectContent>
  </Select>
);

export function McpTokensManager({ tokens, mcpUrl }: { tokens: McpToken[]; mcpUrl: string }) {
  const router = useRouter();
  const { confirm, dialogProps } = useConfirm();
  const [tab, setTab] = useState<"claude" | "cursor" | "cli">("claude");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [clientName, setClientName] = useState("");
  const [createScope, setCreateScope] = useState<McpTokenScope>("full");
  const [newToken, setNewToken] = useState<string | null>(null);
  const revokedCount = tokens.filter((t) => t.revoked === 1).length;

  const tokenPlaceholder = "YOUR_TOKEN";
  const headers = { Authorization: `Bearer ${tokenPlaceholder}` };
  const mcpConfig = { mcpServers: { firefly: { url: mcpUrl, headers } } };
  const clientConfig = JSON.stringify(mcpConfig, null, 2);
  const cliCommand = [
    `curl -X POST ${mcpUrl}`,
    `  -H "Authorization: Bearer ${tokenPlaceholder}"`,
    '  -H "Content-Type: application/json"',
    `  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
  ].join(" \\\n");

  const confirmDelete = (
    title: string,
    description: string,
    confirmLabel: string,
    run: () => Promise<void>,
  ) =>
    void confirm({
      title,
      description,
      confirmLabel,
      cancelLabel: "取消",
      variant: "destructive",
      onConfirm: async () => {
        setError(null);
        try {
          await run();
          router.refresh();
        } catch (err) {
          toast.danger(errMsg(err, "操作失败"));
        }
      },
    });

  const handleCreate = async () => {
    const client_name = clientName.trim();
    if (!client_name) return;
    setError(null);
    setCreating(true);
    try {
      const body = { client_name, scope: createScope };
      const r = await callApi<{ access_token: string }>(
        API,
        "POST",
        "Failed to create token",
        body,
      );
      setNewToken(r.access_token);
      setClientName("");
      router.refresh();
    } catch (err) {
      setError(errMsg(err, "Failed to create token"));
    } finally {
      setCreating(false);
    }
  };

  const handleScope = async (tokenId: string, scope: McpTokenScope) => {
    try {
      await callApi(`${API}/${tokenId}`, "PATCH", "Failed to update scope", { scope });
      toast.success("权限已更新");
      router.refresh();
    } catch (err) {
      toast.danger(errMsg(err, "Failed to update scope"));
    }
  };

  const handlePurge = () => {
    const desc = `永久删除全部 ${revokedCount} 个已撤销的令牌？此操作无法撤销。`;
    confirmDelete("删除已撤销的令牌", desc, "全部删除", async () => {
      const r = await callApi<{ deleted: number }>(
        API,
        "DELETE",
        "Failed to delete revoked tokens",
      );
      toast.success(`已删除 ${r.deleted} 个已撤销令牌`);
    });
  };

  const handleAction = (t: McpToken, rev: boolean) => {
    const desc = rev
      ? "确定要永久删除此已撤销的令牌吗？此操作无法撤销。"
      : "确定要撤销此令牌吗？使用此令牌的客户端将立即失去访问权限。";
    const url = `${API}/${t.id}${rev ? "?action=delete" : ""}`;
    confirmDelete(rev ? "删除令牌" : "撤销令牌", desc, rev ? "删除" : "撤销", async () => {
      await callApi(url, "DELETE", rev ? "Failed to delete token" : "Failed to revoke token");
      toast.success(rev ? "令牌已删除" : "令牌已撤销");
    });
  };

  const onTab = (v: string) => setTab(v as "claude" | "cursor" | "cli");
  const onName = (e: ChangeEvent<HTMLInputElement>) => setClientName(e.target.value);
  const onKeyDown = (e: KeyboardEvent) => e.key === "Enter" && void handleCreate();
  const clearToken = () => setNewToken(null);
  const createDisabled = creating || !clientName.trim();

  const renderRow = (t: McpToken) => {
    const rev = t.revoked === 1;
    const Icon = t.scope === "author" ? ShieldCheck : Shield;
    const onRowAction = () => handleAction(t, rev);
    const aria = `${t.client_name ?? "令牌"} 权限`;
    const scopeCtrl = rev ? (
      <span className={`inline-flex items-center gap-1 text-xs ${MUTED}`}>
        <Icon className="h-3.5 w-3.5" />
        {t.scope === "author" ? "作者" : "完整"}
      </span>
    ) : (
      scopeSelect(t.scope, (s) => void handleScope(t.id, s), { size: "sm", "aria-label": aria })
    );
    return (
      <TableRow key={t.id}>
        <TableCell className="font-medium">{t.client_name ?? "—"}</TableCell>
        <TableCell className="hidden sm:table-cell">
          <Code>{t.access_token_preview}…</Code>
        </TableCell>
        <TableCell>{scopeCtrl}</TableCell>
        <TableCell className={`hidden md:table-cell ${MUTED}`}>{fmtDate(t.last_used_at)}</TableCell>
        <TableCell className={`hidden lg:table-cell ${MUTED}`}>{fmtDate(t.created_at)}</TableCell>
        <TableCell>
          <Badge tone={rev ? "neutral" : "success"} dot>
            {rev ? "已撤销" : "有效"}
          </Badge>
        </TableCell>
        <TableCell textAlign="end">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onRowAction}
            aria-label={rev ? "删除" : "撤销"}
            title={rev ? "删除" : "撤销"}
          >
            {rev ? (
              <Trash2 className="text-basalt-danger" aria-hidden="true" />
            ) : (
              <Ban className="text-basalt-danger" aria-hidden="true" />
            )}
          </Button>
        </TableCell>
      </TableRow>
    );
  };

  const guide = (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="rounded-basalt-md bg-basalt-secondary p-2">
          <Terminal className={`h-5 w-5 ${MUTED}`} strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-basalt-foreground">配置指南</h3>
          <p className={`mt-1 text-xs leading-relaxed ${MUTED}`}>
            通过 Model Context Protocol 将 AI Agent
            连接到博客。在下方创建令牌，然后将配置粘贴到客户端。
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <span className={`block text-xs font-medium ${MUTED}`}>MCP 端点</span>
        <ClipboardText text={mcpUrl} copyLabel="复制 MCP 端点" />
      </div>
      <ol className={`list-inside list-decimal space-y-1 text-xs leading-relaxed ${MUTED}`}>
        <li>在下方创建令牌 — 名称与客户端对应（如 &quot;Claude Code&quot;）。</li>
        <li>复制令牌（仅显示一次），替换配置中的 YOUR_TOKEN。</li>
        <li>将配置粘贴到客户端的 MCP 设置文件中，然后重启客户端。</li>
      </ol>
      <div className="min-w-0 space-y-2">
        <SegmentControl aria-label={TAB_LBL} value={tab} onValueChange={onTab} options={TABS} />
        <CodeBlock title={tab === "cli" ? "bash" : "json"}>
          {tab === "cli" ? cliCommand : clientConfig}
        </CodeBlock>
      </div>
      <p className={`text-xs ${MUTED}`}>
        16 个工具可用 — 文章（增删改查 + AI 摘要）、标签（增删改查）、分类（增删改查）。
      </p>
    </div>
  );

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="MCP 令牌"
        description="创建和管理 MCP 访问令牌及其权限范围。"
        backHref="/admin"
        backLabel="返回管理"
      />
      {guide}
      <hr className="border-basalt-border" />
      {error && <Banner tone="danger">{error}</Banner>}
      {newToken && (
        <LayerCard outlined>
          <LayerCard.Body className="space-y-3">
            <Banner
              tone="success"
              size="sm"
              title="令牌创建成功！请立即复制 — 此后将无法再次查看。"
              action={
                <Banner.Action variant="ghost" size="sm" onClick={clearToken}>
                  关闭
                </Banner.Action>
              }
            />
            <ClipboardText text={newToken} copyLabel="复制令牌" />
            <p className={`text-xs ${MUTED}`}>此令牌仅显示一次，请安全保存。</p>
          </LayerCard.Body>
        </LayerCard>
      )}
      <div className="flex flex-wrap items-end gap-3 sm:flex-nowrap">
        <Field
          htmlFor="mcp-client-name"
          label="客户端名称"
          className="w-full min-w-0 sm:w-auto sm:flex-1"
        >
          <Input
            id="mcp-client-name"
            value={clientName}
            onChange={onName}
            placeholder="e.g. Claude Code"
            onKeyDown={onKeyDown}
          />
        </Field>
        <Field htmlFor="mcp-scope" label="权限" className="w-32 shrink-0">
          {scopeSelect(createScope, setCreateScope, { id: "mcp-scope" })}
        </Field>
        <Button onClick={handleCreate} disabled={createDisabled} loading={creating} icon={<Plus />}>
          {creating ? "创建中…" : "创建令牌"}
        </Button>
      </div>
      {tokens.length === 0 ? (
        <LayerCard>
          <LayerCard.Empty icon={<KeyRound />} title={EMPTY_MSG} />
        </LayerCard>
      ) : (
        <div className="space-y-3">
          {revokedCount > 0 && (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={handlePurge}
                icon={<Trash2 className="text-basalt-danger" />}
              >
                {`删除 ${revokedCount} 个已撤销`}
              </Button>
            </div>
          )}
          <LayerCard padding="none">
            <div className="overflow-x-auto" data-basalt-table-container="" data-edge="attached">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>客户端</TableHead>
                    <TableHead className="hidden sm:table-cell">令牌</TableHead>
                    <TableHead>权限</TableHead>
                    <TableHead className="hidden md:table-cell">最后使用</TableHead>
                    <TableHead className="hidden lg:table-cell">创建时间</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead textAlign="end" />
                  </TableRow>
                </TableHeader>
                <TableBody>{tokens.map(renderRow)}</TableBody>
              </Table>
            </div>
          </LayerCard>
        </div>
      )}
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
