"use client";

import { type ChangeEvent, type KeyboardEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@nocoo/basalt/components/button";
import { ClipboardText } from "@nocoo/basalt/components/clipboard-text";
import { CodeBlock } from "@nocoo/basalt/components/code";
import { ConfirmDialog, useConfirm } from "@nocoo/basalt/components/confirm-dialog";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { SegmentControl } from "@nocoo/basalt/components/segment-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@nocoo/basalt/components/select";
import { toast } from "@nocoo/basalt/components/toast";
import { Ban, KeyRound, Plus, Shield, ShieldCheck, Terminal, Trash2 } from "@nocoo/basalt/icons";
import { EmptyState } from "@/components/empty-state";
import type { McpToken, McpTokenScope } from "@/models/types";
import { AdminPageHeader } from "./page-header";

const TABS = [
  { value: "claude", label: "Claude Code" },
  { value: "cursor", label: "Cursor" },
  { value: "cli", label: "cURL" },
] as const;

const API = "/api/mcp/tokens";
const MUTED = "text-basalt-muted-foreground";
const TD = "px-4 py-3";
const HEAD_CLS = `border-b border-basalt-border bg-basalt-secondary/50 text-left font-medium ${MUTED}`;
const ACTION_CLS =
  "rounded-md p-1.5 text-basalt-muted-foreground transition-colors hover:bg-basalt-destructive/10 hover:text-basalt-destructive";
const PURGE_CLS = `inline-flex items-center gap-1.5 text-xs transition-colors hover:text-basalt-destructive ${MUTED}`;
const ROW_CLS =
  "border-b border-basalt-border transition-colors last:border-0 hover:bg-basalt-accent/50";
const CODE_CLS = "rounded bg-basalt-secondary px-1.5 py-0.5 font-mono text-xs";
const CLOSE_CLS = "underline hover:text-basalt-foreground";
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
    const statusCls = rev ? MUTED : "text-green-600 dark:text-green-400";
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
      <tr key={t.id} className={ROW_CLS}>
        <td className={`${TD} font-medium`}>{t.client_name ?? "—"}</td>
        <td className={`hidden ${TD} sm:table-cell`}>
          <code className={CODE_CLS}>{t.access_token_preview}…</code>
        </td>
        <td className={TD}>{scopeCtrl}</td>
        <td className={`hidden ${TD} md:table-cell ${MUTED}`}>{fmtDate(t.last_used_at)}</td>
        <td className={`hidden ${TD} lg:table-cell ${MUTED}`}>{fmtDate(t.created_at)}</td>
        <td className={TD}>
          <span className={`text-xs font-medium ${statusCls}`}>{rev ? "已撤销" : "有效"}</span>
        </td>
        <td className={`${TD} text-right`}>
          <button
            type="button"
            onClick={onRowAction}
            className={ACTION_CLS}
            title={rev ? "删除" : "撤销"}
          >
            {rev ? <Trash2 className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
          </button>
        </td>
      </tr>
    );
  };

  const guide = (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-basalt-secondary p-2">
          <Terminal className={`h-5 w-5 ${MUTED}`} strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-basalt-foreground">配置指南</h3>
          <p className={`mt-0.5 text-xs leading-relaxed ${MUTED}`}>
            通过 Model Context Protocol 将 AI Agent
            连接到博客。在下方创建令牌，然后将配置粘贴到客户端。
          </p>
        </div>
      </div>
      <div className="space-y-1.5">
        <span className={`block text-xs font-medium ${MUTED}`}>MCP 端点</span>
        <ClipboardText text={mcpUrl} copyLabel="复制 MCP 端点" />
      </div>
      <ol className={`list-inside list-decimal space-y-1 text-xs leading-relaxed ${MUTED}`}>
        <li>在下方创建令牌 — 名称与客户端对应（如 &quot;Claude Code&quot;）。</li>
        <li>复制令牌（仅显示一次），替换配置中的 YOUR_TOKEN。</li>
        <li>将配置粘贴到客户端的 MCP 设置文件中，然后重启客户端。</li>
      </ol>
      <div className="space-y-2">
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
      {error && (
        <div className="rounded-widget border border-basalt-destructive/50 bg-basalt-destructive/10 px-4 py-3 text-sm text-basalt-destructive">
          {error}
        </div>
      )}
      {newToken && (
        <div className="space-y-2 rounded-widget border border-green-500/50 bg-green-500/10 px-4 py-3 text-sm">
          <p className="font-medium text-green-700 dark:text-green-400">
            令牌创建成功！请立即复制 — 此后将无法再次查看。
          </p>
          <ClipboardText text={newToken} copyLabel="复制令牌" />
          <div className={`flex items-center justify-between text-xs ${MUTED}`}>
            <span>此令牌仅显示一次，请安全保存。</span>
            <button type="button" onClick={clearToken} className={CLOSE_CLS}>
              关闭
            </button>
          </div>
        </div>
      )}
      <div className="flex items-end gap-3">
        <Field htmlFor="mcp-client-name" label="客户端名称" className="flex-1 space-y-1">
          <Input
            id="mcp-client-name"
            value={clientName}
            onChange={onName}
            placeholder="e.g. Claude Code"
            onKeyDown={onKeyDown}
          />
        </Field>
        <Field htmlFor="mcp-scope" label="权限" className="w-32 shrink-0 space-y-1">
          {scopeSelect(createScope, setCreateScope, { id: "mcp-scope" })}
        </Field>
        <Button onClick={handleCreate} disabled={createDisabled} loading={creating} icon={<Plus />}>
          {creating ? "创建中…" : "创建令牌"}
        </Button>
      </div>
      {tokens.length === 0 ? (
        <EmptyState icon={KeyRound} message={EMPTY_MSG} variant="admin" />
      ) : (
        <div className="space-y-3">
          {revokedCount > 0 && (
            <div className="flex justify-end">
              <button type="button" onClick={handlePurge} className={PURGE_CLS}>
                <Trash2 className="h-3.5 w-3.5" />
                {`删除 ${revokedCount} 个已撤销`}
              </button>
            </div>
          )}
          <div className="overflow-x-auto rounded-widget bg-basalt-secondary ring-1 ring-basalt-border/80 shadow-basalt-card">
            <table className="w-full text-sm">
              <thead>
                <tr className={HEAD_CLS}>
                  <th className={`${TD} font-medium`}>客户端</th>
                  <th className={`hidden ${TD} font-medium sm:table-cell`}>令牌</th>
                  <th className={`${TD} font-medium`}>权限</th>
                  <th className={`hidden ${TD} font-medium md:table-cell`}>最后使用</th>
                  <th className={`hidden ${TD} font-medium lg:table-cell`}>创建时间</th>
                  <th className={`${TD} font-medium`}>状态</th>
                  <th className={`${TD} text-right font-medium`} />
                </tr>
              </thead>
              <tbody>{tokens.map(renderRow)}</tbody>
            </table>
          </div>
        </div>
      )}
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
