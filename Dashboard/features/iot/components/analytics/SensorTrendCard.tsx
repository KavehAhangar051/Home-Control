"use client";

import { Download, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { memo, useId, useMemo } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import {
  type SensorChartPoint,
  useSensorLineChart,
} from "@/components/charts/use-sensor-line-chart";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SensorStatistics, SensorTrend } from "./sensorAnalytics";

export interface SensorTrendCardProps {
  points: readonly SensorChartPoint[];
  statistics: SensorStatistics | null;
  trend: SensorTrend | null;
  unit: string;
  decimals: number;
  rangeLabel: string;
  rangeSeconds: number;
  windowStart: number;
  sensorLabel: string;
  thresholdLines: readonly { value: number; label: string }[];
  animationsEnabled: boolean;
  canExport: boolean;
  canClear: boolean;
  onExport: () => void;
  onClear: () => void;
}

const TREND_FORMATTERS: readonly Intl.NumberFormat[] = [
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 3 }),
];

function format(value: number, decimals: number): string {
  return TREND_FORMATTERS[Math.min(3, Math.max(0, Math.round(decimals)))].format(value);
}

function trendTone(trend: SensorTrend | null): string {
  if (trend === null || trend.direction === "flat") return "text-text-secondary";

  return trend.direction === "rising" ? "text-emerald-600" : "text-sky-600";
}

/**
 * The history chart. On a phone it keeps the plot full-bleed, the range switch
 * at thumb height and the statistics in one compact row under the line instead
 * of three nested cards.
 */
export const SensorTrendCard = memo(function SensorTrendCard({
  points,
  statistics,
  trend,
  unit,
  decimals,
  rangeLabel,
  rangeSeconds,
  windowStart,
  sensorLabel,
  thresholdLines,
  animationsEnabled,
  canExport,
  canClear,
  onExport,
  onClear,
}: SensorTrendCardProps) {
  const chartId = useId();
  const dashboardReduced = useDashboardReducedMotion();
  const systemReduced = useReducedMotion();
  const chartAnimationsEnabled = animationsEnabled && !dashboardReduced && systemReduced !== true;

  const chartRef = useSensorLineChart({
    points,
    windowStart,
    windowSeconds: rangeSeconds,
    unit,
    label: sensorLabel,
    thresholdLines,
    animationsEnabled: chartAnimationsEnabled,
  });

  const hasChart = points.length >= 2;
  const TrendIcon = trend?.direction === "falling" ? TrendingDown : TrendingUp;

  const trendText = useMemo(() => {
    if (trend === null) return "برای روند حداقل ۳ نمونه لازم است";

    if (trend.direction === "flat") return "بدون تغییر معنادار";

    const sign = trend.direction === "rising" ? "+" : "−";

    return `${sign}${format(Math.abs(trend.delta), decimals)} ${unit} · ${format(Math.abs(trend.perHour), decimals)} ${unit}/ساعت`;
  }, [decimals, trend, unit]);

  const chartSummary = statistics
    ? `${sensorLabel}, ${rangeLabel}: کمینه ${format(statistics.min, decimals)} ${unit}، میانگین ${format(statistics.average, decimals)} ${unit}، بیشینه ${format(statistics.max, decimals)} ${unit}. ${trendText}.`
    : `${sensorLabel}, ${rangeLabel}: داده کافی برای رسم نمودار نیست. ${trendText}.`;

  return (
    <section
      aria-label={`نمودار ${sensorLabel} در بازه ${rangeLabel}`}
      className="@container/sensor-trend min-w-0 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid"
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 pt-3 @sm/sensor-trend:gap-3 @sm/sensor-trend:px-4">
        <div className="min-w-0 flex-1">
          <h2 className="heading-panel">روند اندازه‌گیری</h2>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] tabular-nums text-text-muted">
            <TrendIcon className={cn("size-3.5 shrink-0", trendTone(trend))} aria-hidden="true" />
            <span dir="auto" className="min-w-0 truncate">
              {trendText}
            </span>
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-bg-main px-2 py-0.5 text-[11px] font-medium tabular-nums text-text-secondary">
          {statistics ? `${format(statistics.count, 0)} نمونه` : "بدون نمونه"}
        </span>
      </header>

      <div id={chartId} role="img" aria-label={chartSummary} className="mt-2 min-w-0 px-1">
        {hasChart ? (
          <div
            ref={chartRef}
            aria-hidden="true"
            className="h-44 min-h-44 w-full min-w-0 @sm/sensor-trend:h-56"
          />
        ) : (
          <div className="mx-2 flex h-44 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-color bg-bg-main/40 px-4 text-center @sm/sensor-trend:h-56">
            <p className="text-sm font-semibold text-text-primary">داده کافی برای نمودار نیست</p>
            <p className="max-w-xs text-xs leading-5 text-text-secondary">
              نمونه‌برداری هر ۳۰ ثانیه، فقط وقتی داشبورد باز و سخت‌افزار متصل است.
            </p>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-1 divide-y divide-border-color border-t border-border-color text-center [direction:ltr] @md/sensor-trend:grid-cols-3 @md/sensor-trend:divide-x @md/sensor-trend:divide-y-0">
        <div className="min-w-0 px-1 py-2 @sm/sensor-trend:px-2">
          <dt className="truncate text-[11px] text-text-muted">کمینه</dt>
          <dd
            className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm"
            dir="ltr"
          >
            {statistics ? `${format(statistics.min, decimals)} ${unit}` : "—"}
          </dd>
        </div>
        <div className="min-w-0 px-1 py-2 @sm/sensor-trend:px-2">
          <dt className="truncate text-[11px] text-text-muted">میانگین</dt>
          <dd
            className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm"
            dir="ltr"
          >
            {statistics ? `${format(statistics.average, decimals)} ${unit}` : "—"}
          </dd>
        </div>
        <div className="min-w-0 px-1 py-2 @sm/sensor-trend:px-2">
          <dt className="truncate text-[11px] text-text-muted">بیشینه</dt>
          <dd
            className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm"
            dir="ltr"
          >
            {statistics ? `${format(statistics.max, decimals)} ${unit}` : "—"}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color px-3 py-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={`دریافت CSV برای ${sensorLabel}`}
          onClick={onExport}
          disabled={!canExport}
          className="min-h-11 min-w-11 gap-1.5 px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <Download className="size-3.5" aria-hidden="true" />
          CSV
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onClear}
          disabled={!canClear}
          className="min-h-11 min-w-11 gap-1.5 px-2 text-xs text-text-secondary hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          پاک کردن تاریخچه
        </Button>
      </div>
    </section>
  );
});
