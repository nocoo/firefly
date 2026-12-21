"use client";

import { useCallback, useEffect, useState } from "react";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { Skeleton } from "@nocoo/basalt/components/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@nocoo/basalt/components/tabs";
import { ToggleGroup, ToggleGroupItem } from "@nocoo/basalt/components/toggle-group";
import { FileText, FolderOpen, Tags } from "@nocoo/basalt/icons";
import type { AnalyticsSummaryResponse, SourceDetailResponse } from "@/models/analytics-types";
import {
  PERIOD_OPTIONS,
  SOURCE_TYPES,
  type SourceType,
  formatNumber,
} from "./analytics/chart-helpers";
import { AnalyticsSourceTab, OverviewCards } from "./analytics/source-tabs";
import { TrafficTrend } from "./analytics/traffic-trend";
import { AdminPageSkeleton } from "./loading-skeleton";
import { AdminPageHeader } from "./page-header";
import { SystemMemoryCard } from "./system-memory-card";

const TAB_LABELS: Record<SourceType, string> = {
  human: "人类",
  search: "搜索",
  ai: "AI",
  other: "其他",
};

export interface ContentStats {
  postCount: number;
  categoryCount: number;
  tagCount: number;
}

export function AnalyticsDashboard({ contentStats }: { contentStats?: ContentStats } = {}) {
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState<AnalyticsSummaryResponse | null>(null);
  const [sourceCache, setSourceCache] = useState<Partial<Record<SourceType, SourceDetailResponse>>>(
    {},
  );
  const [activeTab, setActiveTab] = useState<SourceType>("human");
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [tabLoading, setTabLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = useCallback(async (d: number) => {
    setSummaryLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/analytics?days=${d}`);
      if (!res.ok) throw new Error("获取分析数据失败");
      setSummary((await res.json()) as AnalyticsSummaryResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "获取分析数据失败");
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const fetchSourceDetail = useCallback(async (type: SourceType, d: number) => {
    setTabLoading(true);
    try {
      const res = await fetch(`/api/analytics/source?type=${type}&days=${d}`);
      if (!res.ok) return;
      const json = (await res.json()) as SourceDetailResponse;
      setSourceCache((prev) => ({ ...prev, [type]: json }));
    } catch {
      // Non-critical tab fetch error
    } finally {
      setTabLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary(days);
    fetchSourceDetail(activeTab, days);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- activeTab is owned by handleTabChange
  }, [days, fetchSummary, fetchSourceDetail]);

  const pageHeader = (
    <AdminPageHeader
      title="概览"
      description={
        summary
          ? `访问统计：${summary.period.startDate} — ${summary.period.endDate}`
          : "查看博客访问趋势、来源分布与内容数据。"
      }
      backHref="/"
      backLabel="返回首页"
      actions={
        summary ? (
          <ToggleGroup
            type="single"
            value={String(days)}
            onValueChange={(value) => {
              if (!value) return;
              setDays(Number(value));
              setSourceCache({});
            }}
            aria-label="统计周期"
          >
            {PERIOD_OPTIONS.map((o) => (
              <ToggleGroupItem key={o.value} value={String(o.value)}>
                {o.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : undefined
      }
    />
  );

  if (error && !summary) {
    return (
      <div className="space-y-6">
        {pageHeader}
        <div className="flex items-center justify-center py-20 text-basalt-destructive">
          获取分析数据失败
        </div>
      </div>
    );
  }
  if (summaryLoading && !summary) {
    return (
      <div className="space-y-6">
        {pageHeader}
        <AdminPageSkeleton label="正在加载概览统计" />
      </div>
    );
  }
  if (!summary) return pageHeader;

  const currentTabData = sourceCache[activeTab];
  const tabCounts: Record<SourceType, number> = {
    human: summary.overview.human,
    search: summary.overview.search,
    ai: summary.overview.ai,
    other: summary.overview.otherBot,
  };
  const contentItems = contentStats
    ? [
        [FileText, "已发布文章", contentStats.postCount] as const,
        [FolderOpen, "分类", contentStats.categoryCount] as const,
        [Tags, "标签", contentStats.tagCount] as const,
      ]
    : [];

  return (
    <div className="space-y-6">
      {pageHeader}
      <div className="grid gap-6 lg:grid-cols-10">
        <div className="space-y-6 lg:col-span-7">
          <TrafficTrend daily={summary.daily} />
          <Tabs
            value={activeTab}
            onValueChange={(v) => {
              const type = v as SourceType;
              setActiveTab(type);
              if (!sourceCache[type]) fetchSourceDetail(type, days);
            }}
            className="space-y-4"
          >
            <TabsList className="w-full">
              {SOURCE_TYPES.map((type) => (
                <TabsTrigger key={type} value={type} className="flex-1 gap-2">
                  <span>{TAB_LABELS[type]}</span>
                  <span className="rounded-full bg-basalt-background/50 px-1.5 py-0.5 text-2xs leading-none tabular-nums text-basalt-muted-foreground">
                    {formatNumber(tabCounts[type])}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>

            {tabLoading && !currentTabData ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="正在加载来源统计"
                className="grid gap-4 lg:grid-cols-2"
              >
                {[0, 1].map((i) => (
                  <LayerCard key={i} className="space-y-3" aria-hidden="true">
                    <Skeleton height={16} width="60%" />
                    {[0, 1, 2, 3, 4].map((j) => (
                      <Skeleton key={j} height={16} />
                    ))}
                  </LayerCard>
                ))}
              </div>
            ) : currentTabData ? (
              <AnalyticsSourceTab data={currentTabData} />
            ) : null}
          </Tabs>
        </div>

        <div className="space-y-4 lg:col-span-3">
          {contentItems.length > 0 && (
            <div className="space-y-2">
              {contentItems.map(([Icon, label, value], i) => (
                <div
                  key={label}
                  className="animate-fade-up flex items-center gap-3 rounded-widget bg-basalt-secondary p-4 ring-1 ring-basalt-border/80 shadow-basalt-card"
                  style={{ animationDelay: `${i * 60}ms` }}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-basalt-background">
                    <Icon className="h-4 w-4 text-basalt-muted-foreground" strokeWidth={1.5} />
                  </div>
                  <div>
                    <p className="text-sm text-basalt-muted-foreground">{label}</p>
                    <p className="font-display text-xl font-semibold text-basalt-foreground">
                      {value}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
          <OverviewCards overview={summary.overview} days={days} />
          <SystemMemoryCard />
        </div>
      </div>
    </div>
  );
}
