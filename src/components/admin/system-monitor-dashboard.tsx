"use client";

import { Button } from "@nocoo/basalt/components/button";
import { Activity, Clock, Cpu, HardDrive, RefreshCw, TrendingUp } from "@nocoo/basalt/icons";
import { AdminPageSkeleton } from "./loading-skeleton";
import { AdminPageHeader } from "./page-header";
import {
  MemoryHistoryChart,
  type SystemStats,
  formatTimeAgo,
  formatUptime,
  useMemoryStats,
} from "./system-memory-card";

const STATUS_STYLE = {
  healthy: {
    bg: "bg-green-500/10 border-green-500/30",
    text: "text-green-600 dark:text-green-400",
  },
  warning: {
    bg: "bg-amber-500/10 border-amber-500/30",
    text: "text-amber-600 dark:text-amber-400",
  },
  critical: { bg: "bg-red-500/10 border-red-500/30", text: "text-red-600 dark:text-red-400" },
} as const;

function assessMemory(memory: SystemStats["memory"]) {
  const heapPct = (memory.current.heapUsedMB / memory.current.heapTotalMB) * 100;
  const rssGB = memory.current.rssMB / 1024;
  const limitGB = 4;
  let status: keyof typeof STATUS_STYLE = "healthy";
  const messages: string[] = [];

  if (heapPct > 85) {
    status = "critical";
    messages.push("堆内存使用率过高（>85%）。建议检查内存泄漏或增加内存限制。");
  } else if (heapPct > 70) {
    status = "warning";
    messages.push("堆内存使用率偏高（>70%）。请持续关注内存压力。");
  }

  if (rssGB > limitGB * 0.8) {
    status = "critical";
    messages.push(`RSS（${rssGB.toFixed(1)}GB）接近容器限制（${limitGB}GB）。存在 OOM 风险。`);
  } else if (rssGB > limitGB * 0.6) {
    if (status !== "critical") status = "warning";
    messages.push(
      `RSS（${rssGB.toFixed(1)}GB）已达容器限制的 ${Math.round((rssGB / limitGB) * 100)}%。`,
    );
  }

  if (messages.length === 0) messages.push("内存使用正常，无需立即处理。");
  return { status, messages };
}

export function SystemMonitorDashboard() {
  const { stats, loading, error, lastUpdated, refresh } = useMemoryStats(10_000);

  const header = (
    <AdminPageHeader
      title="系统监控"
      description={`查看服务内存占用、历史趋势与运行状态。${lastUpdated ? ` 上次更新：${formatTimeAgo(lastUpdated)}` : ""}`}
      backHref="/admin"
      backLabel="返回管理"
      actions={
        stats ? (
          <Button variant="outline" size="sm" icon={<RefreshCw />} onClick={refresh}>
            刷新
          </Button>
        ) : undefined
      }
    />
  );

  if (loading) {
    return (
      <div className="space-y-6">
        {header}
        <AdminPageSkeleton label="正在加载系统监控" />
      </div>
    );
  }
  if (error || !stats) {
    return (
      <div className="space-y-6">
        {header}
        <div className="flex items-center justify-center py-20 text-basalt-muted-foreground">
          {error ?? "No data available"}
        </div>
      </div>
    );
  }

  const { memory } = stats;
  const heapPct = Math.round((memory.current.heapUsedMB / memory.current.heapTotalMB) * 100);
  const { status, messages } = assessMemory(memory);

  const cards = [
    {
      icon: HardDrive,
      label: "堆内存使用",
      value: `${memory.current.heapUsedMB} MB`,
      subtext: `占比 ${heapPct}%，共 ${memory.current.heapTotalMB} MB`,
      trend:
        memory.current.heapUsedMB > memory.summary.avgHeapMB ? ("up" as const) : ("down" as const),
    },
    {
      icon: Cpu,
      label: "RSS（总内存）",
      value: `${memory.current.rssMB} MB`,
      subtext: "进程总内存",
    },
    {
      icon: TrendingUp,
      label: "峰值 / 平均",
      value: `${memory.summary.peakHeapMB} MB`,
      subtext: `平均：${memory.summary.avgHeapMB} MB`,
    },
    {
      icon: Clock,
      label: "运行时间",
      value: formatUptime(memory.summary.uptimeSeconds, true),
      subtext: `已采集 ${memory.summary.sampleCount} 个样本`,
    },
  ];

  return (
    <div className="space-y-6">
      {header}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ icon: Icon, label, value, subtext, trend }, i) => (
          <div
            key={label}
            className="animate-fade-up rounded-widget bg-basalt-secondary p-4 ring-1 ring-basalt-border/80 shadow-basalt-card"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-basalt-muted-foreground">
                <Icon className="h-4 w-4" />
                {label}
              </div>
              {trend && (
                <TrendingUp
                  className={`h-4 w-4 ${trend === "up" ? "text-basalt-warning" : "rotate-180 text-basalt-success"}`}
                />
              )}
            </div>
            <div className="mt-2 font-display text-2xl font-semibold tabular-nums text-basalt-foreground">
              {value}
            </div>
            <div className="mt-1 text-xs text-basalt-muted-foreground">{subtext}</div>
          </div>
        ))}
      </div>

      <div className="rounded-widget bg-basalt-secondary ring-1 ring-basalt-border/80 shadow-basalt-card">
        <div className="border-b border-basalt-border/50 px-6 py-4">
          <h3 className="flex items-center gap-2 text-sm font-medium text-basalt-foreground">
            <Activity className="h-4 w-4" />
            内存使用趋势（48小时）
          </h3>
        </div>
        <div className="p-6">
          {memory.history.length > 1 ? (
            <MemoryHistoryChart history={memory.history} variant="full" />
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-basalt-muted-foreground">
              {`已采集 ${memory.summary.sampleCount} 个样本`}
            </div>
          )}
        </div>
      </div>

      <div className={`rounded-widget p-6 ${STATUS_STYLE[status].bg}`}>
        <h3 className={`flex items-center gap-2 text-sm font-medium ${STATUS_STYLE[status].text}`}>
          <Activity className="h-4 w-4" />
          内存评估
        </h3>
        <ul className="mt-3 space-y-1.5 text-sm">
          {messages.map((rec, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
              {rec}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
