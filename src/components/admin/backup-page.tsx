"use client";

import { type ChangeEvent, useState } from "react";
import { Badge } from "@nocoo/basalt/components/badge";
import { Button } from "@nocoo/basalt/components/button";
import { ClipboardText } from "@nocoo/basalt/components/clipboard-text";
import { Field } from "@nocoo/basalt/components/field";
import { Input } from "@nocoo/basalt/components/input";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { CloudUpload, KeyRound, Pencil, Plug, RefreshCw, Trash2, X } from "@nocoo/basalt/icons";
import { cn } from "@/lib/utils";
import {
  type BackyHistoryResponse,
  type BackyPushDetail,
  formatFileSize,
  formatTimeAgo,
} from "@/models/backup";
import { AdminPageHeader } from "./page-header";

interface BackupConfig {
  webhookUrl: string;
  maskedApiKey: string;
}
type Busy = "save" | "test" | "push" | "history" | "pull";

const MUTED = "text-basalt-muted-foreground";
const URL_PH = "https://example.com/api/webhook/...";
const ICON_SM = "h-3.5 w-3.5";

async function reqJson<T = Record<string, unknown>>(url: string, method = "GET", body?: unknown) {
  const opts: RequestInit = body
    ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : {};
  const res = await fetch(url, { method, ...opts });
  return { res, data: (await res.json().catch(() => ({}))) as T };
}

export function BackupPage(p: {
  initialConfig: BackupConfig | null;
  initialPullKey: string | null;
}) {
  const [config, setConfig] = useState(p.initialConfig);
  const [edit, setEdit] = useState(p.initialConfig ? null : { url: "", key: "" });
  const [busy, setBusy] = useState<Busy | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pushDetail, setPushDetail] = useState<BackyPushDetail | null>(null);
  const [history, setHistory] = useState<BackyHistoryResponse | null>(null);
  const [pullKey, setPullKey] = useState(p.initialPullKey);

  const run = async (action: Busy, fail: string | null, fn: () => Promise<void>) => {
    setBusy(action);
    if (action !== "history" && action !== "pull") setMessage(null);
    try {
      await fn();
    } catch (e) {
      if (fail) setMessage({ ok: false, text: e instanceof Error ? e.message : fail });
    } finally {
      setBusy(null);
    }
  };

  const onSave = () =>
    edit &&
    run("save", "保存失败", async () => {
      const body = { webhookUrl: edit.url, ...(edit.key ? { apiKey: edit.key } : {}) };
      const { res, data } = await reqJson<{ error?: string }>("/api/backup", "PUT", body);
      if (!res.ok) throw new Error(data.error ?? "保存失败");
      const { data: next } = await reqJson<{ webhookUrl: string; apiKey: string }>("/api/backup");
      setConfig({ webhookUrl: next.webhookUrl, maskedApiKey: next.apiKey });
      setEdit(null);
      setMessage({ ok: true, text: "配置已保存" });
    });

  const onDelete = async () => {
    if (!(await fetch("/api/backup", { method: "DELETE" }).catch(() => null))) return;
    setConfig(null);
    setEdit({ url: "", key: "" });
    setHistory(null);
    setPushDetail(null);
    setMessage(null);
  };

  const onTest = () =>
    run("test", "连接失败", async () => {
      const { data: d } = await reqJson<{ ok: boolean; status?: number }>(
        "/api/backup/test",
        "POST",
      );
      setMessage({ ok: d.ok, text: d.ok ? "连接成功" : `连接失败 (${d.status})` });
    });

  const onPush = () =>
    run("push", "推送失败", async () => {
      setPushDetail(null);
      const { data: d } = await reqJson<BackyPushDetail>("/api/backup/push", "POST");
      setPushDetail(d);
      setMessage({ ok: d.ok, text: d.ok ? "推送成功" : d.message });
      if (d.ok && d.history) setHistory(d.history);
    });

  const onRefresh = () =>
    run("history", null, async () => {
      const { res, data } = await reqJson<BackyHistoryResponse>("/api/backup/history");
      if (res.ok) setHistory(data);
    });

  const runPull = (method: "POST" | "DELETE") =>
    run("pull", null, async () => {
      const { data } = await reqJson<{ key: string }>("/api/backup/pull-key", method);
      setPullKey(method === "POST" ? data.key : null);
    });

  const pullUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/api/backup/pull`;
  const req = pushDetail?.request;
  const resetEdit = (next: { url: string; key: string } | null) => {
    setEdit(next);
    setMessage(null);
  };
  const openEdit = () => config && resetEdit({ url: config.webhookUrl, key: "" });
  const setEditK = (k: "url" | "key") => (e: ChangeEvent<HTMLInputElement>) =>
    edit && setEdit({ ...edit, [k]: e.target.value });
  const pullPost = () => void runPull("POST");
  const pullDel = () => void runPull("DELETE");
  const isBusy = busy !== null;
  const pullBusy = busy === "pull";
  const saveDisabled = busy === "save" || !edit?.url || (!config && !edit?.key);
  const keyPh = config ? "留空则保持不变" : "Bearer token";
  const pullPairs = [
    ["Webhook URL", pullUrl],
    ["X-Webhook-Key", pullKey ?? ""],
  ] as const;
  const pullBtn = { size: "sm" as const, disabled: pullBusy };

  const editForm = edit && (
    <>
      <Field label="Webhook URL">
        <Input value={edit.url} onChange={setEditK("url")} placeholder={URL_PH} />
      </Field>
      <Field label="API Key">
        <Input type="password" value={edit.key} onChange={setEditK("key")} placeholder={keyPh} />
      </Field>
      <div className="flex gap-2">
        <Button onClick={onSave} disabled={saveDisabled} loading={busy === "save"}>
          {busy === "save" ? "保存中..." : "保存"}
        </Button>
        {config && (
          <Button variant="ghost" icon={<X />} onClick={() => resetEdit(null)}>
            取消
          </Button>
        )}
      </div>
    </>
  );

  const historyList = !history?.recent_backups.length ? (
    <p className={`text-sm ${MUTED}`}>
      {history ? "暂无备份记录" : "推送备份后将显示远程备份记录。"}
    </p>
  ) : (
    <div className="divide-y divide-basalt-border">
      {history.recent_backups.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <div className="flex min-w-0 items-center gap-3">
            <Badge tone={e.environment === "prod" ? "success" : "warning"}>{e.environment}</Badge>
            <span className={`truncate font-mono text-xs ${MUTED}`}>{e.tag}</span>
          </div>
          <div className={`flex shrink-0 items-center gap-4 text-xs ${MUTED}`}>
            <span>{formatFileSize(e.file_size)}</span>
            <span>{formatTimeAgo(e.created_at)}</span>
          </div>
        </div>
      ))}
    </div>
  );

  const stats = req
    ? Object.entries(req.backupStats)
        .map(([k, v]) => `${v} ${k}`)
        .join(" · ")
    : "";

  const statusView = config && (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <code className={`block max-w-md truncate text-xs ${MUTED}`}>{config.webhookUrl}</code>
          <div className={`text-xs ${MUTED}`}>Key: {config.maskedApiKey}</div>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={openEdit}
            aria-label="编辑备份配置"
            title="编辑"
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDelete}
            aria-label="删除备份配置"
            title="删除"
          >
            <Trash2 className="text-basalt-danger" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" icon={<Plug />} onClick={onTest} disabled={isBusy}>
          {busy === "test" ? "测试中..." : "测试连接"}
        </Button>
        <Button size="sm" icon={<CloudUpload />} onClick={onPush} disabled={isBusy}>
          {busy === "push" ? "推送中..." : "推送备份"}
        </Button>
      </div>
      {message && (
        <p className={`text-sm ${message.ok ? "text-basalt-success" : "text-basalt-danger"}`}>
          {message.text}
        </p>
      )}
      {req && (
        <div className="space-y-1 rounded-basalt-md bg-basalt-well p-3 font-mono text-xs">
          <div>Tag: {req.tag}</div>
          <div>File: {req.fileName}</div>
          <div>Size: {formatFileSize(req.fileSizeBytes)}</div>
          {pushDetail.durationMs && <div>Duration: {pushDetail.durationMs}ms</div>}
          <div className={MUTED}>{stats}</div>
        </div>
      )}
      <div className="space-y-3 border-t border-basalt-border pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-basalt-foreground">备份记录</h3>
          <Button variant="ghost" size="sm" onClick={onRefresh} disabled={busy === "history"}>
            <RefreshCw className={cn(`mr-1 ${ICON_SM}`, busy === "history" && "animate-spin")} />
            刷新
          </Button>
        </div>
        {historyList}
      </div>
    </>
  );

  const pullBody = pullKey ? (
    <div className="space-y-4">
      {pullPairs.map(([label, text]) => (
        <div key={label} className="space-y-2">
          <span className={`block text-xs font-medium ${MUTED}`}>{label}</span>
          <ClipboardText text={text} copyLabel={`复制 ${label}`} />
        </div>
      ))}
      <div
        className={`overflow-x-auto rounded-basalt-md bg-basalt-well p-3 font-mono text-xs ${MUTED}`}
      >
        <div>curl -X POST {pullUrl} \</div>
        <div className="pl-4">-H &quot;X-Webhook-Key: {pullKey}&quot;</div>
      </div>
      <div className="flex gap-2">
        <Button {...pullBtn} variant="outline" icon={<RefreshCw />} onClick={pullPost}>
          重新生成
        </Button>
        <Button
          {...pullBtn}
          variant="ghost"
          icon={<Trash2 className="text-basalt-danger" />}
          onClick={pullDel}
        >
          撤销
        </Button>
      </div>
    </div>
  ) : (
    <Button variant="outline" icon={<KeyRound />} onClick={pullPost} disabled={pullBusy}>
      生成凭证
    </Button>
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="备份"
        description="配置站点数据备份推送与恢复所需的连接信息。"
        backHref="/admin"
        backLabel="返回管理"
      />
      <LayerCard>
        <LayerCard.Header>
          <LayerCard.Title className="flex items-center gap-2">
            <CloudUpload className="h-5 w-5 text-basalt-muted-foreground" />
            远程备份
          </LayerCard.Title>
          <LayerCard.Description>将博客数据推送至 Backy 远程备份服务。</LayerCard.Description>
        </LayerCard.Header>
        <LayerCard.Body className="space-y-4">{edit ? editForm : statusView}</LayerCard.Body>
      </LayerCard>
      <LayerCard>
        <LayerCard.Header>
          <LayerCard.Title className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-basalt-muted-foreground" />
            拉取 Webhook
          </LayerCard.Title>
          <LayerCard.Description>生成凭证供 Backy 定时拉取触发备份推送。</LayerCard.Description>
        </LayerCard.Header>
        <LayerCard.Body>{pullBody}</LayerCard.Body>
      </LayerCard>
    </div>
  );
}
