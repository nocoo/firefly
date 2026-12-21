import Link from "next/link";
import type { MonthlyArchive } from "@/data/entities/post-types";

export function ArchiveHeatmap({
  archives,
  year,
}: {
  archives: readonly MonthlyArchive[];
  year?: number;
}) {
  const filtered = year ? archives.filter((a) => a.year === year) : archives;
  const maxCount = filtered.reduce((m, a) => Math.max(m, a.count), 0);
  if (filtered.length === 0 || maxCount === 0) return null;

  const byYear = new Map<number, Map<number, number>>();
  for (const a of filtered) {
    const months = byYear.get(a.year) ?? new Map<number, number>();
    months.set(a.month, a.count);
    byYear.set(a.year, months);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);

  return (
    <div className="archive-heatmap" role="figure" aria-label="文章发布频次">
      {years.map((y) => {
        const months = byYear.get(y);
        return (
          <div key={y} className="archive-heatmap-row">
            <Link href={`/archive/${y}`} className="archive-heatmap-year">
              {y}
            </Link>
            <div className="archive-heatmap-cells">
              {Array.from({ length: 12 }, (_, i) => {
                const m = i + 1;
                const count = months?.get(m) ?? 0;
                const label = `${y} 年 ${m} 月，${count} 篇`;
                if (count === 0) {
                  return (
                    <span
                      key={m}
                      className="archive-heatmap-cell archive-heatmap-cell-empty"
                      role="img"
                      title={label}
                      aria-label={label}
                    />
                  );
                }
                return (
                  <Link
                    key={m}
                    href={`/archive/${y}-${String(m).padStart(2, "0")}`}
                    className="archive-heatmap-cell"
                    style={
                      { "--cell-intensity": (count / maxCount).toFixed(2) } as React.CSSProperties
                    }
                    title={label}
                    aria-label={label}
                  >
                    <span className="sr-only">
                      {y} 年 {m} 月：{count}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
