"use client";

import { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FilterBar } from "@nocoo/basalt/components/filter-bar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@nocoo/basalt/components/select";
import type { PostYearCount } from "@/data/entities/post";
import type { Category, Tag } from "@/models/types";
import { POST_STATUS_LABELS } from "./post-form-helpers";

const ALL = "all";
export const MONTH_LABELS = [
  "",
  "一月",
  "二月",
  "三月",
  "四月",
  "五月",
  "六月",
  "七月",
  "八月",
  "九月",
  "十月",
  "十一月",
  "十二月",
];
export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export function FilterSelect({
  value,
  onValueChange,
  placeholder,
  options,
  emptyLabel,
  disabled,
  className = "w-[8.5rem]",
  ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  options: ReadonlyArray<readonly [string, string]>;
  emptyLabel?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const selectVal = emptyLabel !== undefined ? value || ALL : value;
  const handleChange = (v: string) => onValueChange(emptyLabel !== undefined && v === ALL ? "" : v);
  return (
    <Select
      value={selectVal}
      onValueChange={handleChange}
      {...(disabled ? { disabled: true } : {})}
    >
      <SelectTrigger
        size="sm"
        className={className}
        {...(ariaLabel ? { "aria-label": ariaLabel } : {})}
      >
        <SelectValue placeholder={placeholder ?? emptyLabel} />
      </SelectTrigger>
      <SelectContent>
        {emptyLabel !== undefined && <SelectItem value={ALL}>{emptyLabel}</SelectItem>}
        {options.map(([val, label]) => (
          <SelectItem key={val} value={val}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PostFilters({
  categories,
  tags,
  yearCounts,
}: {
  categories: Category[];
  tags: Tag[];
  yearCounts: PostYearCount[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const updateFilter = useCallback(
    (key: string, value: string) => {
      const sp = new URLSearchParams(searchParams.toString());
      if (value) sp.set(key, value);
      else sp.delete(key);
      if (key === "year" && !value) sp.delete("month");
      sp.delete("page");
      router.push(`/admin/posts?${sp.toString()}`);
    },
    [router, searchParams],
  );

  const hasActive = ["status", "category", "tag", "year", "month"].some((k) => searchParams.has(k));
  const currentYear = searchParams.get("year") ?? "";

  return (
    <FilterBar
      label="筛选文章"
      active={hasActive}
      onClear={() => router.push("/admin/posts")}
      clearLabel="重置"
    >
      <FilterSelect
        value={searchParams.get("status") ?? ""}
        onValueChange={(v) => updateFilter("status", v)}
        emptyLabel="全部状态"
        options={Object.entries(POST_STATUS_LABELS)}
      />
      <FilterSelect
        value={searchParams.get("category") ?? ""}
        onValueChange={(v) => updateFilter("category", v)}
        emptyLabel="全部分类"
        options={categories.map((c) => [c.id, c.name] as const)}
      />
      {tags.length > 0 && (
        <FilterSelect
          value={searchParams.get("tag") ?? ""}
          onValueChange={(v) => updateFilter("tag", v)}
          emptyLabel="全部标签"
          options={tags.map((t) => [t.id, t.name] as const)}
        />
      )}
      <FilterSelect
        value={currentYear}
        onValueChange={(v) => updateFilter("year", v)}
        emptyLabel="全部年份"
        options={yearCounts.map(({ year, count }) => [String(year), `${year} (${count})`] as const)}
      />
      <FilterSelect
        value={searchParams.get("month") ?? ""}
        onValueChange={(v) => updateFilter("month", v)}
        emptyLabel="全部月份"
        disabled={!currentYear}
        options={MONTHS.map((m) => [String(m), MONTH_LABELS[m]] as const)}
      />
    </FilterBar>
  );
}
