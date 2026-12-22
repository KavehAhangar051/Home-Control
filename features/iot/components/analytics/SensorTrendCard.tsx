"use client";

import {
  ChevronDown,
  Download,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "@/components/ui/dashboard-direct-icons";
import { memo, useId, useMemo, useState } from "react";
import {
  type SensorChartBarDatum,
  type SensorChartPoint,
  type SensorChartThresholdLine,
  type SensorChartVariant,
  useSensorLineChart,
} from "@/components/charts/use-sensor-line-chart";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SensorStatistics, SensorTrend } from "./sensorAnalytics";
import {
  type DigitalAnalyticsSummary,
  formatDurationCompact,
  formatSensorNumber,
  type SensorProfile,
} from "./sensorKind";

export interface SensorTrendCardProps {
  profile: SensorProfile;
  points: readonly SensorChartPoint[];
  bars?: readonly SensorChartBarDatum[];
  statistics: SensorStatistics | null;
  digitalSummary?: DigitalAnalyticsSummary | null;
  trend: SensorTrend | null;
  rangeLabel: string;
  rangeSeconds: number;
  windowStart: number;
  sensorLabel: string;
  thresholdLines: readonly SensorChartThresholdLine[];
  animationsEnabled: boolean;
  themeKey: string;
  canExport: boolean;
  canClear: boolean;
  onExport: () => void;
  onClear: () => void;
}

const LOG_TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function trendTone(trend: SensorTrend | null): string {
  if (trend === null || trend.direction === "flat") return "text-text-secondary";
  return trend.direction === "rising" ? "text-success" : "text-info";
}

/**
 * Type-aware EvilCharts/ECharts trend card with view-mode switching (prototype-figure),
 * gap-aware & colorblind-friendly styling, and a non-hover individual readings table
 * (show-individuals).
 */
export const SensorTrendCard = memo(function SensorTrendCard({
  profile,
  points,
  bars = [],
  statistics,
  digitalSummary,
  trend,
  rangeLabel,
  rangeSeconds,
  windowStart,
  sensorLabel,
  thresholdLines,
  animationsEnabled,
  themeKey,
  canExport,
  canClear,
  onExport,
  onClear,
}: SensorTrendCardProps) {
  const chartId = useId();
  const tableId = useId();
  const dashboardReduced = useDashboardReducedMotion();
  const chartAnimationsEnabled = animationsEnabled && !dashboardReduced;

  const isDigital = profile.category === "digital";
  const [analogMode, setAnalogMode] = useState<"area" | "points">("area");
  const [digitalMode, setDigitalMode] = useState<"step" | "bars">("step");
  const [logOpen, setLogOpen] = useState(false);

  const variant: SensorChartVariant = isDigital
    ? digitalMode === "bars"
      ? "digital_bars"
      : "digital_step"
    : analogMode === "points"
      ? "analog_points"
      : "analog_area";

  const chartRef = useSensorLineChart({
    points,
    bars,
    variant,
    windowStart,
    windowSeconds: rangeSeconds,
    unit: profile.unit,
    label: sensorLabel,
    activeLabel: profile.activeLabel,
    inactiveLabel: profile.inactiveLabel,
    thresholdLines: isDigital ? [] : thresholdLines,
    animationsEnabled: chartAnimationsEnabled,
    themeKey,
  });

  const hasChart = isDigital
    ? digitalMode === "bars"
      ? bars.some((b) => b.count > 0) || points.length >= 1
      : points.length >= 1
    : points.length >= 1;

  const TrendIcon = trend?.direction === "falling" ? TrendingDown : TrendingUp;

  const trendText = useMemo(() => {
    if (isDigital) {
      const count = digitalSummary?.activationCount ?? 0;
      const duty = digitalSummary?.dutyCyclePercent ?? 0;
      return `${formatSensorNumber(count, 0)} فعال‌سازی · ${formatSensorNumber(duty, 0)}% زمان فعال`;
    }
    if (trend === null) return "برای روند حداقل ۳ نمونه لازم است";
    if (trend.direction === "flat") return "بدون تغییر معنادار";
    const sign = trend.direction === "rising" ? "+" : "−";
    return `${sign}${formatSensorNumber(Math.abs(trend.delta), profile.decimals)} ${profile.unit} · ${formatSensorNumber(Math.abs(trend.perHour), profile.decimals)} ${profile.unit}/ساعت`;
  }, [digitalSummary, isDigital, profile.decimals, profile.unit, trend]);

  const recentRows = useMemo(() => {
    const start = Math.max(0, points.length - 12);
    const slice = points.slice(start).reverse();
    return slice.map((point, idx) => {
      const prev = idx < slice.length - 1 ? slice[idx + 1] : start > 0 ? points[start - 1] : null;
      return {
        at: point.at,
        value: point.value,
        delta: prev ? point.value - prev.value : null,
      };
    });
  }, [points]);

  const chartSummary = isDigital
    ? `${sensorLabel}، ${rangeLabel}: ${trendText}.`
    : statistics
      ? `${sensorLabel}، ${rangeLabel}: کمینه ${formatSensorNumber(statistics.min, profile.decimals)} ${profile.unit}، میانگین ${formatSensorNumber(statistics.average, profile.decimals)} ${profile.unit}، بیشینه ${formatSensorNumber(statistics.max, profile.decimals)} ${profile.unit}. ${trendText}.`
      : `${sensorLabel}، ${rangeLabel}: داده کافی برای رسم نمودار نیست. ${trendText}.`;

  return (
    <section
      aria-label={`نمودار ${sensorLabel} در بازه ${rangeLabel}`}
      className="@container/sensor-trend min-w-0 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid"
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 pt-3 @sm/sensor-trend:gap-3 @sm/sensor-trend:px-4">
        <div className="min-w-0 flex-1">
          <h2 className="heading-panel">
            {isDigital ? "تحلیل رخدادهای ورودی" : "روند اندازه‌گیری"}
          </h2>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] tabular-nums text-text-muted">
            {!isDigital && (
              <TrendIcon className={cn("size-3.5 shrink-0", trendTone(trend))} aria-hidden="true" />
            )}
            <span dir="auto" className="min-w-0 truncate">
              {trendText}
            </span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-border-color bg-bg-main p-0.5 text-[11px]">
            {isDigital ? (
              <>
                <button
                  type="button"
                  aria-pressed={digitalMode === "step"}
                  onClick={() => setDigitalMode("step")}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1 font-medium transition-colors",
                    digitalMode === "step"
                      ? "bg-card-bg-solid text-text-primary shadow-sm"
                      : "text-text-muted hover:text-text-primary",
                  )}
                >
                  خط زمانی
                </button>
                <button
                  type="button"
                  aria-pressed={digitalMode === "bars"}
                  onClick={() => setDigitalMode("bars")}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1 font-medium transition-colors",
                    digitalMode === "bars"
                      ? "bg-card-bg-solid text-text-primary shadow-sm"
                      : "text-text-muted hover:text-text-primary",
                  )}
                >
                  تعداد رخدادها
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={analogMode === "area"}
                  onClick={() => setAnalogMode("area")}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1 font-medium transition-colors",
                    analogMode === "area"
                      ? "bg-card-bg-solid text-text-primary shadow-sm"
                      : "text-text-muted hover:text-text-primary",
                  )}
                >
                  پیوسته
                </button>
                <button
                  type="button"
                  aria-pressed={analogMode === "points"}
                  onClick={() => setAnalogMode("points")}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1 font-medium transition-colors",
                    analogMode === "points"
                      ? "bg-card-bg-solid text-text-primary shadow-sm"
                      : "text-text-muted hover:text-text-primary",
                  )}
                >
                  نقاط فردی
                </button>
              </>
            )}
          </div>
          <span className="rounded-full bg-bg-main px-2 py-0.5 text-[11px] font-medium tabular-nums text-text-secondary">
            {statistics ? `${formatSensorNumber(statistics.count, 0)} نمونه` : "بدون نمونه"}
          </span>
        </div>
      </header>

      <div id={chartId} role="img" aria-label={chartSummary} className="mt-2 min-w-0 px-1">
        {hasChart ? (
          <div
            ref={chartRef}
            aria-hidden="true"
            className="h-48 min-h-48 w-full min-w-0 @sm/sensor-trend:h-60"
          />
        ) : (
          <div className="mx-2 flex h-44 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-color bg-bg-main/40 px-4 text-center @sm/sensor-trend:h-56">
            <p className="text-sm font-semibold text-text-primary">داده کافی برای نمودار نیست</p>
            <p className="max-w-xs text-xs leading-5 text-text-secondary">
              با اتصال برد (Local یا Online) و دریافت نخستین خوانش واقعی، نمودار و تاریخچه اینجا رسم
              و ذخیره می‌شود.
            </p>
          </div>
        )}
      </div>

      {isDigital ? (
        <dl className="grid grid-cols-1 divide-y divide-border-color border-t border-border-color text-center @md/sensor-trend:grid-cols-3 @md/sensor-trend:divide-x @md/sensor-trend:divide-y-0">
          <div className="min-w-0 px-2 py-2">
            <dt className="truncate text-[11px] text-text-muted">تعداد فعال‌سازی</dt>
            <dd className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm">
              {formatSensorNumber(digitalSummary?.activationCount ?? 0, 0)} بار
            </dd>
          </div>
          <div className="min-w-0 px-2 py-2">
            <dt className="truncate text-[11px] text-text-muted">مجموع زمان فعال</dt>
            <dd className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm">
              {formatDurationCompact(digitalSummary?.activeDurationMs ?? 0)}
            </dd>
          </div>
          <div className="min-w-0 px-2 py-2">
            <dt className="truncate text-[11px] text-text-muted">تغییرات وضعیت</dt>
            <dd className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm">
              {formatSensorNumber(digitalSummary?.transitionCount ?? 0, 0)} بار
            </dd>
          </div>
        </dl>
      ) : (
        <dl className="grid grid-cols-1 divide-y divide-border-color border-t border-border-color text-center [direction:ltr] @md/sensor-trend:grid-cols-3 @md/sensor-trend:divide-x @md/sensor-trend:divide-y-0">
          <div className="min-w-0 px-1 py-2 @sm/sensor-trend:px-2">
            <dt className="truncate text-[11px] text-text-muted">کمینه</dt>
            <dd
              className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm"
              dir="ltr"
            >
              {statistics
                ? `${formatSensorNumber(statistics.min, profile.decimals)} ${profile.unit}`
                : "—"}
            </dd>
          </div>
          <div className="min-w-0 px-1 py-2 @sm/sensor-trend:px-2">
            <dt className="truncate text-[11px] text-text-muted">میانگین</dt>
            <dd
              className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm"
              dir="ltr"
            >
              {statistics
                ? `${formatSensorNumber(statistics.average, profile.decimals)} ${profile.unit}`
                : "—"}
            </dd>
          </div>
          <div className="min-w-0 px-1 py-2 @sm/sensor-trend:px-2">
            <dt className="truncate text-[11px] text-text-muted">بیشینه</dt>
            <dd
              className="truncate text-xs font-semibold tabular-nums text-text-primary @sm/sensor-trend:text-sm"
              dir="ltr"
            >
              {statistics
                ? `${formatSensorNumber(statistics.max, profile.decimals)} ${profile.unit}`
                : "—"}
            </dd>
          </div>
        </dl>
      )}

      {points.length > 0 && (
        <div className="border-t border-border-color">
          <button
            type="button"
            aria-expanded={logOpen}
            aria-controls={tableId}
            onClick={() => setLogOpen((open) => !open)}
            className="flex min-h-10 w-full cursor-pointer items-center justify-between px-3 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            <span>
              {isDigital
                ? "فهرست آخرین رخدادهای ثبت‌شده"
                : "فهرست خوانش‌های فردی (بدون نیاز به هاور)"}
            </span>
            <ChevronDown
              className={cn("size-4 transition-transform duration-150", logOpen && "rotate-180")}
              aria-hidden="true"
            />
          </button>
          <div
            id={tableId}
            hidden={!logOpen}
            className="max-h-56 overflow-auto border-t border-border-color/60 px-3 py-2"
          >
            <table className="w-full text-start text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border-color text-[11px] text-text-muted">
                  <th className="py-1.5 text-start font-medium">زمان</th>
                  <th className="py-1.5 text-start font-medium">{isDigital ? "وضعیت" : "مقدار"}</th>
                  <th className="py-1.5 text-end font-medium">{isDigital ? "نوع" : "تغییر"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-color/40">
                {recentRows.map((row) => (
                  <tr key={row.at}>
                    <td className="py-1.5 font-mono text-text-secondary" dir="ltr">
                      {LOG_TIME_FORMATTER.format(row.at)}
                    </td>
                    <td className="py-1.5 font-semibold text-text-primary">
                      {isDigital ? (
                        row.value >= 0.5 ? (
                          profile.activeLabel
                        ) : (
                          profile.inactiveLabel
                        )
                      ) : (
                        <bdi dir="ltr">
                          {formatSensorNumber(row.value, profile.decimals)} {profile.unit}
                        </bdi>
                      )}
                    </td>
                    <td className="py-1.5 text-end text-text-muted">
                      {isDigital ? (
                        row.delta === null ? (
                          "شروع"
                        ) : row.delta > 0 ? (
                          "فعال شد"
                        ) : row.delta < 0 ? (
                          "غیرفعال شد"
                        ) : (
                          "ثابت"
                        )
                      ) : row.delta === null ? (
                        "—"
                      ) : (
                        <bdi dir="ltr">
                          {row.delta > 0 ? "+" : row.delta < 0 ? "−" : ""}
                          {formatSensorNumber(Math.abs(row.delta), profile.decimals)}
                        </bdi>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
