import { jsonResponse, withApi } from "@/lib/api";
import { getDb } from "@/lib/db";
import {
  getAnalyticsOverview,
  getAnalyticsDailyTrend,
  getAnalyticsAggregates,
  computePeriodDates,
} from "@/data/analytics";
import type { AnalyticsSummaryResponse } from "@/models/analytics-types";

export const GET = withApi(
  async (request) => {
    const raw = parseInt(request.nextUrl.searchParams.get("days") ?? "", 10);
    const days = Number.isNaN(raw) ? 30 : Math.min(Math.max(raw, 1), 365);
    const db = getDb();
    const [overview, daily, aggregates] = await Promise.all([
      getAnalyticsOverview(db, days),
      getAnalyticsDailyTrend(db, days),
      getAnalyticsAggregates(db, days),
    ]);
    const { startDate, endDate } = computePeriodDates(days);
    const response: AnalyticsSummaryResponse = {
      overview,
      daily,
      aggregates,
      period: { days, startDate, endDate },
    };
    return jsonResponse(response);
  },
  { logLabel: "Analytics API error", fallbackMessage: "Failed to fetch analytics" },
);
