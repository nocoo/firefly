"use client";

import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import type { AnalyticsDailyTrend } from "@/models/analytics-types";
import { CHART_MARGIN, SOURCE_COLORS, formatDateLabel, formatNumber } from "./chart-helpers";
import { AXIS_PROPS, DashboardResponsiveContainer, GRID_PROPS, NoData, Panel } from "./primitives";

const SERIES = [
  ["human", "gradHuman", "Human", "人类访客", SOURCE_COLORS.human],
  ["search", "gradSearch", "Search", "搜索引擎", SOURCE_COLORS.search],
  ["ai", "gradAi", "AI", "AI 爬虫", SOURCE_COLORS.ai],
  ["otherBot", "gradOther", "Other", "其他爬虫", SOURCE_COLORS.other],
] as const;

function TrafficTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey: string; value: number; color: string; name: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((sum, e) => sum + e.value, 0);
  return (
    <div className="rounded-widget border border-basalt-border bg-basalt-popover p-2.5 shadow-sm">
      <p className="mb-1 text-xs font-medium text-basalt-foreground">
        {label ? formatDateLabel(label) : ""}
      </p>
      <div className="mb-1 flex items-center gap-2 border-b border-basalt-border/50 pb-1 text-xs">
        <span className="text-basalt-muted-foreground">Total</span>
        <span className="ml-auto font-medium text-basalt-foreground">{formatNumber(total)}</span>
      </div>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center gap-2 text-xs">
          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
          <span className="text-basalt-muted-foreground">{entry.name}</span>
          <span className="ml-auto font-medium text-basalt-foreground">
            {formatNumber(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function TrafficTrend({ daily }: { daily: AnalyticsDailyTrend[] }) {
  if (daily.length === 0) {
    return (
      <Panel title="流量趋势">
        <NoData />
      </Panel>
    );
  }

  return (
    <Panel title="流量趋势">
      <div className="mb-3 flex items-center gap-4">
        {SERIES.map(([key, , legend, , color]) => (
          <div key={key} className="flex items-center gap-1.5">
            <div className="h-2 w-2 rounded-full" style={{ background: color }} />
            <span className="text-xs text-basalt-muted-foreground">{legend}</span>
          </div>
        ))}
      </div>
      <div className="h-[260px] md:h-[300px]">
        <DashboardResponsiveContainer width="100%" height="100%">
          <AreaChart data={daily} margin={CHART_MARGIN}>
            <defs>
              {SERIES.map(([, grad, , , color]) => (
                <linearGradient key={grad} id={grad} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="date" tickFormatter={formatDateLabel} {...AXIS_PROPS} />
            <YAxis {...AXIS_PROPS} width={48} />
            <Tooltip content={<TrafficTooltip />} isAnimationActive={false} />
            {SERIES.map(([key, grad, , name, color]) => (
              <Area
                key={key}
                type="monotone"
                dataKey={key}
                name={name}
                stroke={color}
                strokeWidth={2}
                fill={`url(#${grad})`}
                stackId="1"
              />
            ))}
          </AreaChart>
        </DashboardResponsiveContainer>
      </div>
    </Panel>
  );
}
