"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { ChartTooltip as BasaltChartTooltip } from "@nocoo/basalt/components/chart";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@nocoo/basalt/components/table";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer as RechartsResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TopPageItem } from "@/models/analytics-types";
import {
  CHART_COLORS,
  CHART_MARGIN,
  H_BAR_MARGIN,
  PIE_COLORS,
  chartAxis,
  formatDateLabel,
  formatNumber,
} from "./chart-helpers";

export const AXIS_PROPS = {
  tick: { fill: chartAxis, fontSize: 11 },
  axisLine: false,
  tickLine: false,
} as const;
export const GRID_PROPS = {
  strokeDasharray: "3 3",
  stroke: chartAxis,
  strokeOpacity: 0.15,
} as const;

export function DashboardResponsiveContainer({
  debounce = 180,
  minWidth = 0,
  minHeight = 0,
  ...props
}: ComponentProps<typeof RechartsResponsiveContainer>) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  const refCallback = useCallback((node: HTMLDivElement | null) => {
    elRef.current = node;
    if (!node) return;
    const { width, height } = node.getBoundingClientRect();
    if (width > 0 && height > 0) setReady(true);
  }, []);

  useEffect(() => {
    if (ready || !elRef.current) return;
    const observer = new ResizeObserver((entries) => {
      if (entries.some((e) => e.contentRect.width > 0 && e.contentRect.height > 0)) {
        setReady(true);
        observer.disconnect();
      }
    });
    observer.observe(elRef.current);
    return () => observer.disconnect();
  }, [ready]);

  return (
    <div ref={refCallback} style={{ width: "100%", height: "100%" }}>
      {ready && (
        <RechartsResponsiveContainer
          debounce={debounce}
          minWidth={minWidth}
          minHeight={minHeight}
          {...props}
        />
      )}
    </div>
  );
}

export function toPageRows(pages: TopPageItem[]) {
  return pages.map((p) => ({
    label: p.title,
    value: p.views,
    muted: !p.isPost,
    ...(p.isPost ? { href: p.path } : {}),
  }));
}

export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <LayerCard className="min-w-0">
      <h3 className="mb-3 text-sm font-medium text-basalt-foreground">{title}</h3>
      {children}
    </LayerCard>
  );
}

export function NoData({ text = "暂无数据" }: { text?: string }) {
  return <p className="py-4 text-sm text-basalt-muted-foreground">{text}</p>;
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value: number;
    color?: string;
    name?: string;
    payload?: { name?: string; fill?: string; percent?: number };
  }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const first = payload[0];
  if (first.payload?.percent !== undefined) {
    return (
      <BasaltChartTooltip>
        <div className="flex items-center gap-2">
          <div className="h-3 w-3 rounded-full" style={{ backgroundColor: first.payload.fill }} />
          <span className="text-sm font-medium text-basalt-foreground">{first.name}</span>
        </div>
        <div className="text-sm text-basalt-muted-foreground">
          {formatNumber(first.value)} ({(first.payload.percent * 100).toFixed(1)}%)
        </div>
      </BasaltChartTooltip>
    );
  }
  return (
    <BasaltChartTooltip>
      {label && (
        <p className="mb-1 text-xs font-medium text-basalt-foreground">{formatDateLabel(label)}</p>
      )}
      {payload.map((entry, idx) => (
        <div key={entry.dataKey ?? idx} className="flex items-center gap-2 text-xs">
          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
          <span className="text-basalt-muted-foreground">
            {entry.name ?? entry.payload?.name ?? ""}
          </span>
          <span className="ml-auto font-medium text-basalt-foreground">
            {formatNumber(entry.value)}
          </span>
        </div>
      ))}
    </BasaltChartTooltip>
  );
}

export function DonutWithLegend({ items }: { items: { name: string; value: number }[] }) {
  const total = items.reduce((s, d) => s + d.value, 0);
  const data = items.map((d, i) => ({
    ...d,
    fill: PIE_COLORS[i % PIE_COLORS.length],
    percent: total > 0 ? d.value / total : 0,
  }));
  if (data.length === 0) return <NoData />;

  return (
    <div className="flex flex-col items-center">
      <div className="h-40 w-full max-w-52">
        <DashboardResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="50%"
              outerRadius="80%"
              strokeWidth={0}
              paddingAngle={2}
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.fill} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} isAnimationActive={false} />
          </PieChart>
        </DashboardResponsiveContainer>
      </div>
      <div className="mt-2 grid w-full grid-cols-2 gap-x-4 gap-y-2">
        {data.map((item) => (
          <div key={item.name} className="flex min-w-0 items-center gap-2">
            <div className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.fill }} />
            <span className="truncate text-xs text-basalt-muted-foreground">{item.name}</span>
            <span className="ml-auto text-xs font-medium text-basalt-foreground">
              {formatNumber(item.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RankedTable({
  rows,
  nameLabel,
  secondaryLabel,
  valueLabel = "浏览量",
  secondaryMono = false,
}: {
  rows: { label: string; secondary?: string; value: number; muted?: boolean; href?: string }[];
  nameLabel: string;
  secondaryLabel?: string;
  valueLabel?: string;
  secondaryMono?: boolean;
}) {
  if (rows.length === 0) return <NoData />;
  return (
    <div className="overflow-x-auto">
      <Table density="compact">
        <TableHeader>
          <TableRow>
            <TableHead>{nameLabel}</TableHead>
            {secondaryLabel && <TableHead>{secondaryLabel}</TableHead>}
            <TableHead textAlign="end">{valueLabel}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              <TableCell
                className={`max-w-52 truncate ${row.muted ? "text-basalt-muted-foreground" : ""}`}
              >
                {row.href ? (
                  <a
                    href={row.href}
                    className="hover:underline"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {row.label}
                  </a>
                ) : (
                  row.label
                )}
              </TableCell>
              {secondaryLabel && (
                <TableCell
                  className={`truncate ${secondaryMono ? "max-w-72 font-mono text-xs text-basalt-muted-foreground" : "max-w-52"}`}
                >
                  {row.secondary}
                </TableCell>
              )}
              <TableCell textAlign="end" className="font-medium">
                {formatNumber(row.value)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function HorizontalBarList({
  data,
  color,
}: {
  data: { name: string; value: number }[];
  color: string;
}) {
  if (data.length === 0) return <NoData />;
  return (
    <div style={{ height: Math.max(data.length * 28 + 40, 100) }}>
      <DashboardResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={H_BAR_MARGIN}>
          <CartesianGrid {...GRID_PROPS} horizontal={false} />
          <XAxis type="number" {...AXIS_PROPS} allowDecimals={false} />
          <YAxis type="category" dataKey="name" {...AXIS_PROPS} width={60} />
          <Tooltip content={<ChartTooltip />} isAnimationActive={false} />
          <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} />
        </BarChart>
      </DashboardResponsiveContainer>
    </div>
  );
}

export function BotTimelineChart({
  title,
  dailyByBot,
}: {
  title: string;
  dailyByBot: { date: string; botName: string; count: number }[];
}) {
  const botNames = [...new Set(dailyByBot.map((r) => r.botName))];
  const dailyMap = new Map<string, Record<string, number>>();
  for (const row of dailyByBot) {
    const entry = dailyMap.get(row.date) ?? {};
    entry[row.botName] = row.count;
    dailyMap.set(row.date, entry);
  }
  const timelineData = [...dailyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, counts]) => ({ date, ...counts }));
  if (timelineData.length === 0 || botNames.length === 0) return null;

  return (
    <Panel title={title}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {botNames.map((name, i) => (
          <div key={name} className="flex items-center gap-2">
            <div
              className="h-2 w-2 rounded-full"
              style={{ background: CHART_COLORS[i % CHART_COLORS.length] }}
            />
            <span className="text-xs text-basalt-muted-foreground">{name}</span>
          </div>
        ))}
      </div>
      <div className="h-64">
        <DashboardResponsiveContainer width="100%" height="100%">
          <LineChart data={timelineData} margin={CHART_MARGIN}>
            <CartesianGrid {...GRID_PROPS} vertical={false} />
            <XAxis dataKey="date" tickFormatter={formatDateLabel} {...AXIS_PROPS} />
            <YAxis {...AXIS_PROPS} width={40} />
            <Tooltip content={<ChartTooltip />} isAnimationActive={false} />
            {botNames.map((name, i) => (
              <Line
                key={name}
                type="monotone"
                dataKey={name}
                name={name}
                stroke={CHART_COLORS[i % CHART_COLORS.length]}
                strokeWidth={2}
                dot={false}
              />
            ))}
          </LineChart>
        </DashboardResponsiveContainer>
      </div>
    </Panel>
  );
}
