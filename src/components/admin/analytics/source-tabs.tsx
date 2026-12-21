"use client";

import type {
  AiBotDetailResponse,
  AnalyticsOverview,
  HumanDetailResponse,
  OtherBotDetailResponse,
  SearchDetailResponse,
  SourceDetailResponse,
} from "@/models/analytics-types";
import { CHART_COLORS, formatDelta, formatNumber, formatReferrer } from "./chart-helpers";
import {
  BotTimelineChart,
  DonutWithLegend,
  HorizontalBarList,
  Panel,
  RankedTable,
  toPageRows,
} from "./primitives";

const METRICS = [
  ["总浏览量", "total", "totalDelta"],
  ["人类访客", "human", "humanDelta"],
  ["独立访客", "uniqueVisitors", "uniqueVisitorsDelta"],
  ["搜索引擎", "search", "searchDelta"],
  ["AI 爬虫", "ai", "aiDelta"],
  ["其他爬虫", "otherBot", "otherBotDelta"],
] as const;

export function OverviewCards({ overview, days }: { overview: AnalyticsOverview; days: number }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between px-1">
        <h3 className="text-sm font-medium text-basalt-foreground">概览</h3>
        <span className="text-xs text-basalt-muted-foreground">{`最近 ${days} 天`}</span>
      </div>
      <div className="space-y-2">
        {METRICS.map(([label, valueKey, deltaKey], i) => {
          const value = overview[valueKey];
          const d = formatDelta(overview[deltaKey], value);
          return (
            <div
              key={valueKey}
              className="animate-fade-up rounded-widget bg-basalt-secondary p-3 ring-1 ring-basalt-border/80 shadow-basalt-card"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs text-basalt-muted-foreground">{label}</p>
                <p
                  className={`text-xs tabular-nums ${d.positive === null ? "text-basalt-muted-foreground" : d.positive ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
                >
                  {d.text}
                </p>
              </div>
              <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-basalt-foreground">
                {formatNumber(value)}
              </p>
              <p className="text-2xs text-basalt-muted-foreground/60">{`较前 ${days} 天`}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HumanTab({ data }: { data: HumanDetailResponse }) {
  return (
    <div className="space-y-4">
      <div className="rounded-widget bg-basalt-secondary p-3 text-center ring-1 ring-basalt-border/80 shadow-basalt-card">
        <span className="text-sm text-basalt-muted-foreground">近 24 小时:</span>{" "}
        <span className="font-display text-lg font-semibold tabular-nums">
          {formatNumber(data.recent24h)}
        </span>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="热门页面">
          <RankedTable rows={toPageRows(data.topPages)} nameLabel="页面" />
        </Panel>
        <Panel title="热门来源">
          <RankedTable
            rows={data.topReferrers
              .filter((r) => r.referrer.trim() !== "")
              .map((r) => ({ label: formatReferrer(r.referrer), value: r.views }))}
            nameLabel="来源"
          />
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="设备">
          <DonutWithLegend
            items={data.devices.map((d) => ({ name: d.deviceType, value: d.count }))}
          />
        </Panel>
        <Panel title="浏览器">
          <HorizontalBarList
            data={data.browsers.map((b) => ({ name: b.browser, value: b.count }))}
            color={CHART_COLORS[1]}
          />
        </Panel>
        <Panel title="操作系统">
          <HorizontalBarList
            data={data.os.map((o) => ({ name: o.os, value: o.count }))}
            color={CHART_COLORS[2]}
          />
        </Panel>
        <Panel title="国家">
          <HorizontalBarList
            data={data.countries.map((c) => ({ name: c.country, value: c.count }))}
            color={CHART_COLORS[0]}
          />
        </Panel>
      </div>
    </div>
  );
}

function BotDetailTab({
  data,
  timelineTitle,
}: {
  data: AiBotDetailResponse | SearchDetailResponse;
  timelineTitle: string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="爬虫分布">
          <DonutWithLegend items={data.bots.map((b) => ({ name: b.botName, value: b.count }))} />
        </Panel>
        <Panel title="热门抓取页面">
          <RankedTable rows={toPageRows(data.topPages)} nameLabel="页面" />
        </Panel>
      </div>
      <BotTimelineChart title={timelineTitle} dailyByBot={data.dailyByBot} />
      {"crawlerVsPage" in data && data.crawlerVsPage.length > 0 && (
        <Panel title="爬虫与页面">
          <RankedTable
            nameLabel="爬虫"
            secondaryLabel="页面"
            rows={data.crawlerVsPage.map((r) => ({
              label: r.botName,
              secondary: r.title,
              value: r.count,
              muted: true,
            }))}
          />
        </Panel>
      )}
    </div>
  );
}

function OtherBotTab({ data }: { data: OtherBotDetailResponse }) {
  return (
    <div className="space-y-4">
      <Panel title="分类统计">
        <DonutWithLegend
          items={data.byCategory.map((c) => ({ name: c.category, value: c.count }))}
        />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="社交爬虫">
          <DonutWithLegend
            items={data.socialBots.map((b) => ({ name: b.botName, value: b.count }))}
          />
        </Panel>
        <Panel title="监控爬虫">
          <DonutWithLegend
            items={data.monitorBots.map((b) => ({ name: b.botName, value: b.count }))}
          />
        </Panel>
      </div>
      {data.unknownBots.length > 0 && (
        <Panel title="未知爬虫">
          <RankedTable
            nameLabel="爬虫"
            secondaryLabel="User Agent"
            secondaryMono
            rows={data.unknownBots.map((b) => ({
              label: b.botName,
              secondary: b.userAgent,
              value: b.count,
            }))}
          />
        </Panel>
      )}
    </div>
  );
}

export function AnalyticsSourceTab({ data }: { data: SourceDetailResponse }) {
  if (data.type === "human") return <HumanTab data={data} />;
  if (data.type === "search") return <BotDetailTab data={data} timelineTitle="抓取时间线" />;
  if (data.type === "ai") return <BotDetailTab data={data} timelineTitle="AI 爬虫对比" />;
  return <OtherBotTab data={data} />;
}
