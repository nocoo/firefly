"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Clock, Cpu, HardDrive } from "@nocoo/basalt/icons";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface MemorySnapshot {
  timestamp: number;
  heapUsedMB: number;
  heapTotalMB: number;
  rssMB: number;
  externalMB: number;
  arrayBuffersMB: number;
}

export interface SystemStats {
  memory: {
    current: MemorySnapshot;
    history: MemorySnapshot[];
    summary: {
      peakHeapMB: number;
      avgHeapMB: number;
      sampleCount: number;
      collectionStarted: number | null;
      uptimeSeconds: number;
    };
  };
}

const COLORS = ["hsl(var(--basalt-chart-1))", "hsl(var(--basalt-chart-2))"] as const;
const TOOLTIP_STYLE = {
  backgroundColor: "hsl(var(--basalt-card))",
  border: "1px solid hsl(var(--basalt-border))",
  borderRadius: "6px",
  fontSize: "12px",
};

export function formatMemoryMB(mb: number): { value: string; unit: string } {
  return mb >= 1024
    ? { value: (Math.round((mb / 1024) * 10) / 10).toString(), unit: "GB" }
    : { value: Math.round(mb).toString(), unit: "MB" };
}

export function formatUptime(seconds: number, includeDays = false): string {
  const d = includeDays ? Math.floor(seconds / 86400) : 0;
  const h = Math.floor((includeDays ? seconds % 86400 : seconds) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function formatTimeAgo(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const days = Math.floor(diff / 86_400_000);
  if (days > 0) return `${days}天前`;
  const hours = Math.floor(diff / 3_600_000);
  if (hours > 0) return `${hours}小时前`;
  const mins = Math.floor(diff / 60_000);
  return mins > 0 ? `${mins}分钟前` : "刚刚";
}

export function useMemoryStats(intervalMs: number) {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/system/memory");
      if (!res.ok) {
        if (res.status === 401) return setError("Unauthorized");
        throw new Error("Failed to fetch");
      }
      setStats((await res.json()) as SystemStats);
      setLastUpdated(Date.now());
      setError(null);
    } catch {
      setError("Failed to load memory stats");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), intervalMs);
    return () => clearInterval(id);
  }, [refresh, intervalMs]);

  return { stats, loading, error, lastUpdated, refresh };
}

export function MemoryHistoryChart({
  history,
  variant = "compact",
}: {
  history: MemorySnapshot[];
  variant?: "compact" | "full";
}) {
  const isFull = variant === "full";
  const maxPoints = isFull ? 144 : 96;
  const step = history.length > maxPoints ? Math.ceil(history.length / maxPoints) : 1;
  const data = history
    .filter((_, i) => i % step === 0 || i === history.length - 1)
    .map((s) => ({
      time: new Date(s.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      fullTime: new Date(s.timestamp).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      heap: s.heapUsedMB,
      rss: s.rssMB,
    }));

  if (data.length <= 1) return null;

  return (
    <>
      <div className={isFull ? "h-64" : "h-36"}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            {isFull && (
              <defs>
                {[0, 1].map((i) => (
                  <linearGradient key={i} id={`memGrad${i}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={COLORS[i]} stopOpacity={i === 0 ? 0.3 : 0.2} />
                    <stop offset="95%" stopColor={COLORS[i]} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
            )}
            <CartesianGrid strokeDasharray="3 3" className="stroke-basalt-muted" />
            <XAxis
              dataKey="time"
              tick={{ fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              width={isFull ? 50 : 40}
              tickFormatter={(v) => (isFull ? `${v} MB` : `${v}`)}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              {...(isFull ? { labelFormatter: (_, p) => p[0]?.payload?.fullTime ?? "" } : {})}
              formatter={(value, name) => [
                `${value} MB`,
                name === "heap" ? (isFull ? "堆内存" : "Heap") : isFull ? "RSS（总内存）" : "RSS",
              ]}
            />
            <Area
              type="monotone"
              dataKey="rss"
              stroke={COLORS[1]}
              fill={isFull ? "url(#memGrad1)" : "none"}
              strokeWidth={isFull ? 1.5 : 2}
              {...(isFull ? {} : { strokeDasharray: "4 2" })}
            />
            <Area
              type="monotone"
              dataKey="heap"
              stroke={COLORS[0]}
              fill={isFull ? "url(#memGrad0)" : "none"}
              strokeWidth={2}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div
        className={`flex justify-center gap-6 text-xs text-basalt-muted-foreground ${isFull ? "mt-4" : "mt-2"}`}
      >
        {[
          [COLORS[0], isFull ? "堆内存" : "Heap Used", false],
          [COLORS[1], isFull ? "RSS（总内存）" : "RSS (Total)", !isFull],
        ].map(([color, label, dim]) => (
          <span key={label as string} className="flex items-center gap-1.5">
            <span
              className={`${isFull ? "h-3 w-3 rounded-full" : "h-2 w-4 rounded"}${dim ? " opacity-60" : ""}`}
              style={{ backgroundColor: color as string }}
            />
            {label as string}
          </span>
        ))}
      </div>
    </>
  );
}

export function SystemMemoryCard() {
  const { stats, loading, error } = useMemoryStats(30_000);

  if (loading || error || !stats) {
    return (
      <div className="rounded-widget bg-basalt-secondary p-6 ring-1 ring-basalt-border/80 shadow-basalt-card">
        {loading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-4 w-32 rounded bg-basalt-muted" />
            <div className="h-32 rounded bg-basalt-muted" />
          </div>
        ) : (
          <p className="text-sm text-basalt-muted-foreground">{error ?? "No data"}</p>
        )}
      </div>
    );
  }

  const { current, history, summary } = stats.memory;
  const heapPct =
    current.heapTotalMB > 0 ? Math.round((current.heapUsedMB / current.heapTotalMB) * 100) : 0;
  const [heap, heapTotal, rss, peak, avg] = [
    current.heapUsedMB,
    current.heapTotalMB,
    current.rssMB,
    summary.peakHeapMB,
    summary.avgHeapMB,
  ].map(formatMemoryMB);

  const cells = [
    {
      icon: HardDrive,
      label: "堆内存",
      ...heap,
      sub: `${heapPct}% / ${heapTotal.value} ${heapTotal.unit}`,
    },
    { icon: Cpu, label: "RSS", ...rss, sub: "进程总内存" },
    { icon: Activity, label: "峰值", ...peak, sub: `平均：${avg.value} ${avg.unit}` },
    {
      icon: Clock,
      label: "运行时间",
      value: formatUptime(summary.uptimeSeconds),
      unit: "",
      sub: `${summary.sampleCount} 个样本`,
    },
  ];

  return (
    <div className="rounded-widget bg-basalt-secondary ring-1 ring-basalt-border/80 shadow-basalt-card">
      <div className="border-b border-basalt-border/50 px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-medium text-basalt-foreground">
          <Activity className="h-4 w-4" />
          系统内存
        </h3>
      </div>
      <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        {cells.map(({ icon: Icon, label, value, unit, sub }) => (
          <div key={label} className="space-y-1">
            <div className="flex items-center gap-1 truncate text-xs text-basalt-muted-foreground">
              <Icon className="h-3 w-3 shrink-0" />
              <span>{label}</span>
            </div>
            <div className="truncate text-xl font-semibold tabular-nums sm:text-2xl">
              {value}
              {unit && (
                <span className="ml-1 text-xs font-normal text-basalt-muted-foreground sm:text-sm">
                  {unit}
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-basalt-muted-foreground sm:text-xs">
              {sub}
            </div>
          </div>
        ))}
      </div>
      {history.length > 1 && (
        <div className="border-t border-basalt-border/50 px-4 py-3">
          <MemoryHistoryChart history={history} variant="compact" />
        </div>
      )}
    </div>
  );
}
