"use client";

import { useId, useMemo } from "react";
import { Search01 as SearchSource } from "@/components/animate-ui/icons/hugeicons/search-01";
import { Button } from "@/components/ui/button";
import { createHugeIcon } from "@/components/ui/hugeicon-factory";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot";
import {
  CONDITION_COMPONENT_FILTERS,
  type ConditionComponentFilter,
  type ConditionSegmentKindFilter,
  getConditionComponentFilter,
  getConditionSegmentKind,
  parseConditionComponentFilter,
} from "./conditionSegmentFilters";

const Search01 = createHugeIcon(SearchSource, "Search01");

interface Props {
  segments: Segment[];
  searchQuery: string;
  kindFilter: ConditionSegmentKindFilter;
  componentFilter: ConditionComponentFilter;
  filteredCount: number;
  onSearchQueryChange: (value: string) => void;
  onKindFilterChange: (value: ConditionSegmentKindFilter) => void;
  onComponentFilterChange: (value: ConditionComponentFilter) => void;
  onClearFilters: () => void;
}

const countFormatter = new Intl.NumberFormat("fa-IR");
const formatCount = (value: number) => countFormatter.format(value);

export function ConditionSegmentFilters({
  segments,
  searchQuery,
  kindFilter,
  componentFilter,
  filteredCount,
  onSearchQueryChange,
  onKindFilterChange,
  onComponentFilterChange,
  onClearFilters,
}: Props) {
  const searchId = useId();
  const componentId = useId();
  const componentLabelId = useId();

  const kindCounts = useMemo(() => {
    let digital = 0;
    let analog = 0;

    for (const segment of segments) {
      if (getConditionSegmentKind(segment) === "analog") analog += 1;
      else digital += 1;
    }

    return { all: segments.length, digital, analog };
  }, [segments]);

  const componentCounts = useMemo(() => {
    const counts = new Map<ConditionComponentFilter, number>();

    for (const segment of segments) {
      const component = getConditionComponentFilter(segment);
      counts.set(component, (counts.get(component) ?? 0) + 1);
    }

    return counts;
  }, [segments]);

  const visibleComponentFilters = useMemo(
    () =>
      CONDITION_COMPONENT_FILTERS.filter(
        (option) =>
          (componentCounts.get(option.value) ?? 0) > 0 || option.value === componentFilter,
      ),
    [componentCounts, componentFilter],
  );

  const hasActiveFilters =
    searchQuery.trim().length > 0 || kindFilter !== "all" || componentFilter !== "all";

  const kindOptions: Array<{ value: ConditionSegmentKindFilter; label: string; count: number }> = [
    { value: "all", label: "همه", count: kindCounts.all },
    { value: "digital", label: "دیجیتال", count: kindCounts.digital },
    { value: "analog", label: "آنالوگ", count: kindCounts.analog },
  ];

  return (
    <section
      aria-label="جست‌وجو و فیلتر ورودی‌ها"
      className="@container/condition-filters space-y-2.5 sm:space-y-3"
    >
      <div className="grid grid-cols-1 gap-2.5 @md/condition-filters:grid-cols-[minmax(0,1.4fr)_minmax(12rem,0.8fr)] sm:gap-3">
        <div className="min-w-0 space-y-1.5">
          <label
            htmlFor={searchId}
            className="block text-xs font-medium text-text-secondary sm:text-xs"
          >
            جست‌وجوی ورودی
          </label>
          <div className="relative">
            <Search01
              aria-hidden="true"
              className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
            />
            <Input
              id={searchId}
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              placeholder="نام ورودی، GPIO یا قطعه…"
              autoComplete="off"
              spellCheck={false}
              className="h-11 pe-10 text-base sm:text-sm"
            />
          </div>
        </div>

        <div className="min-w-0 space-y-1.5">
          <span
            id={componentLabelId}
            className="block text-xs font-medium text-text-secondary sm:text-xs"
          >
            نوع قطعه
          </span>
          <Select
            id={componentId}
            aria-labelledby={componentLabelId}
            dir="rtl"
            value={componentFilter}
            onChange={(event) =>
              onComponentFilterChange(parseConditionComponentFilter(event.target.value))
            }
            className="h-11 w-full"
          >
            <option value="all">همه قطعات ({formatCount(segments.length)})</option>
            {visibleComponentFilters.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} ({formatCount(componentCounts.get(option.value) ?? 0)})
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1.5 text-xs font-medium text-text-secondary sm:mb-0 sm:me-1 sm:inline sm:text-xs">
            نوع ورودی
          </legend>
          <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-3 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
            {kindOptions.map((option) => {
              const isActive = kindFilter === option.value;

              return (
                <Button
                  key={option.value}
                  type="button"
                  size="lg"
                  variant={isActive ? "secondary" : "outline"}
                  aria-pressed={isActive}
                  onClick={() => onKindFilterChange(option.value)}
                  className={
                    isActive
                      ? "min-h-11 justify-center gap-1.5 border border-accent3/35 bg-accent3/10 px-2 text-xs text-accent3 sm:gap-2 sm:px-3 sm:text-xs"
                      : "min-h-11 justify-center gap-1.5 px-2 text-xs sm:gap-2 sm:px-3 sm:text-xs"
                  }
                >
                  {option.label}
                  <span className="font-mono text-xs tabular-nums opacity-75 sm:text-xs">
                    {formatCount(option.count)}
                  </span>
                </Button>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          <span
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="text-xs font-medium tabular-nums text-text-secondary sm:text-xs"
          >
            {formatCount(filteredCount)} از {formatCount(segments.length)} ورودی
          </span>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={onClearFilters}
              className="min-h-11 px-2.5 text-xs font-semibold sm:px-3 sm:text-xs"
            >
              پاک‌کردن فیلترها
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
