"use client";

import { Banner } from "@nocoo/basalt/components/banner";
import { Button } from "@nocoo/basalt/components/button";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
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

const STATUS_TONE = {
  healthy: "success",
  warning: "warning",
  critical: "danger",
} as const;

function assessMemory(memory: SystemStats["memory"]) {
  const heapPct = (memory.current.heapUsedMB / memory.current.heapTotalMB) * 100;
  const rssGB = memory.current.rssMB / 1024;
  const limitGB = 4;
  let status: keyof typeof STATUS_TONE = "healthy";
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ icon: Icon, label, value, subtext, trend }, i) => (
          <LayerCard
            key={label}
            className="min-w-0 animate-fade-up"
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
          </LayerCard>
        ))}
      </div>

      <LayerCard>
        <LayerCard.Header divided>
          <LayerCard.Title className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-basalt-muted-foreground" />
            内存使用趋势（48小时）
          </LayerCard.Title>
        </LayerCard.Header>
        <LayerCard.Body>
          {memory.history.length > 1 ? (
            <MemoryHistoryChart history={memory.history} variant="full" />
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-basalt-muted-foreground">
              {`已采集 ${memory.summary.sampleCount} 个样本`}
            </div>
          )}
        </LayerCard.Body>
      </LayerCard>

      <Banner
        tone={STATUS_TONE[status]}
        icon={<Activity className="h-4 w-4" />}
        title="内存评估"
        description={
          <ul className="mt-1 space-y-2 text-sm">
            {messages.map((rec, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                {rec}
              </li>
            ))}
          </ul>
        }
      />
    </div>
  );
}
