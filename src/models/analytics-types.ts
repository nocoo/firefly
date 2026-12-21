export type DeltaValue = number | "new" | null;

export interface AnalyticsOverview {
  total: number;
  human: number;
  search: number;
  ai: number;
  otherBot: number;
  uniqueVisitors: number;
  totalDelta: DeltaValue;
  humanDelta: DeltaValue;
  searchDelta: DeltaValue;
  aiDelta: DeltaValue;
  otherBotDelta: DeltaValue;
  uniqueVisitorsDelta: DeltaValue;
}

export interface AnalyticsDailyTrend {
  date: string;
  human: number;
  search: number;
  ai: number;
  otherBot: number;
}

export interface AnalyticsAggregates {
  countries: { country: string; count: number }[];
  platforms: { os: string; count: number }[];
  browsers: { browser: string; count: number }[];
}

export interface AnalyticsPeriod {
  days: number;
  startDate: string;
  endDate: string;
}

export interface AnalyticsSummaryResponse {
  overview: AnalyticsOverview;
  daily: AnalyticsDailyTrend[];
  aggregates: AnalyticsAggregates;
  period: AnalyticsPeriod;
}

export interface TopPageItem {
  path: string;
  title: string;
  isPost: boolean;
  views: number;
}

export interface BotCount {
  botName: string;
  count: number;
}

export interface BotDetailBase {
  bots: BotCount[];
  topPages: TopPageItem[];
  dailyByBot: { date: string; botName: string; count: number }[];
}

export interface HumanDetailResponse {
  type: "human";
  topPages: TopPageItem[];
  topReferrers: { referrer: string; views: number }[];
  devices: { deviceType: string; count: number }[];
  browsers: { browser: string; count: number }[];
  os: { os: string; count: number }[];
  countries: { country: string; count: number }[];
  cities: { city: string; count: number }[];
  recent24h: number;
}

export interface SearchDetailResponse extends BotDetailBase {
  type: "search";
  crawlerVsPage: { botName: string; path: string; title: string; count: number }[];
}

export interface AiBotDetailResponse extends BotDetailBase {
  type: "ai";
}

export interface OtherBotDetailResponse {
  type: "other";
  byCategory: { category: string; count: number }[];
  socialBots: BotCount[];
  monitorBots: BotCount[];
  unknownBots: { botName: string; userAgent: string; count: number }[];
}

export type SourceDetailResponse =
  HumanDetailResponse | SearchDetailResponse | AiBotDetailResponse | OtherBotDetailResponse;
