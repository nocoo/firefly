export type SourceType = "human" | "search" | "ai" | "other";

export const SOURCE_TYPES: SourceType[] = ["human", "search", "ai", "other"];

const v = (token: string) => `hsl(var(--${token}))`;

export const chartAxis = v("basalt-chart-axis");

export const SOURCE_COLORS: Record<SourceType, string> = {
  human: v("basalt-chart-1"),
  search: v("basalt-chart-2"),
  ai: v("basalt-chart-5"),
  other: v("basalt-chart-4"),
};

export const CHART_COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => v(`basalt-chart-${n}`));
export const PIE_COLORS = CHART_COLORS.slice(0, 5);

export const CHART_MARGIN = { top: 4, right: 4, left: 0, bottom: 0 };
export const H_BAR_MARGIN = { top: 0, right: 4, left: 0, bottom: 0 };

export function formatDateLabel(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatNumber(n: number): string {
  return n.toLocaleString();
}

export function formatDelta(
  delta: number | "new" | null,
  absoluteValue?: number,
): { text: string; positive: boolean | null } {
  if (delta === "new") {
    return {
      text: absoluteValue !== undefined ? `+${formatNumber(absoluteValue)}` : "NEW",
      positive: true,
    };
  }
  if (delta === null) return { text: "—", positive: null };
  return { text: `${delta >= 0 ? "+" : ""}${delta}%`, positive: delta >= 0 };
}

export function formatReferrer(url: string): string {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

export const PERIOD_OPTIONS = [
  { value: 7, label: "7d" },
  { value: 30, label: "30d" },
  { value: 90, label: "90d" },
] as const;
