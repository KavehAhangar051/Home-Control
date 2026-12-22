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
  type ChartConfig,
  EChartsAreaChart,
} from "@/components/evilcharts/charts/echarts-area-chart";
import { EChartsBarChart } from "@/components/evilcharts/charts/echarts-bar-chart";
import { EChartsLineChart } from "@/components/evilcharts/charts/echarts-line-chart";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { downsampleSensorPoints, type SensorStatistics, type SensorTrend } from "./sensorAnalytics";
import {
  buildAnalogAverageBuckets,
  countTimelineGaps,
  type DigitalAnalyticsSummary,
  type EventBucket,
  formatDurationCompact,
  formatSensorNumber,
  getSensorPalette,
  type SensorProfile,
} from "./sensorKind";

export interface SensorTrendThresholdRef {
  value: number;
  label: string;
  kind?: "min" | "max";
}

export interface SensorTrendCardProps {
  profile: SensorProfile;
  points: readonly { at: number; value: number }[];
  bars?: readonly EventBucket[];
  statistics: SensorStatistics | null;
  digitalSummary?: DigitalAnalyticsSummary | null;
  trend: SensorTrend | null;
  rangeLabel: string;
  rangeSeconds: number;
  windowStart: number;
  sensorLabel: string;
  thresholdLines: readonly SensorTrendThresholdRef[];
  animationsEnabled: boolean;
  canExport: boolean;
  canClear: boolean;
  onExport: () => void;
  onClear: () => void;
}

const TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", {
  hour: "2-digit",
  minute: "2-digit",
});

const LOG_TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const GAP_BREAK_MS = 5 * 60 * 1000;

interface AnalogChartRow extends Record<string, unknown> {
  label: string;
  value: number | null;
}

interface AnalogBarRow extends Record<string, unknown> {
  label: string;
  average: number;
}

interface DigitalChartRow extends Record<string, unknown> {
  label: string;
  state: number;
}

interface DigitalBarRow extends Record<string, unknown> {
  label: string;
  count: number;
}

function trendTone(trend: SensorTrend | null): string {
  if (trend === null || trend.direction === "flat") return "text-text-secondary";
  return trend.direction === "rising" ? "text-success" : "text-info";
}

/**
 * Sensor analytics chart card built directly on official EvilCharts ECharts components
 * (`EChartsAreaChart`, `EChartsLineChart`, `EChartsBarChart`) with Iris figure guarantees:
 * - explicit sample denominator & missing-gap breaks (review-figure / improve-figure)
 * - Okabe-Ito palettes + hatched/dotted fills & bordered dots (colorblind-friendly)
 * - genuinely different chart views for the same records (prototype-figure)
 * - non-hover observations table with gap indicators (show-individuals)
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
  const [analogView, setAnalogView] = useState<"area" | "points" | "bars">("area");
  const [digitalView, setDigitalView] = useState<"step" | "bars">("step");
  const [logOpen, setLogOpen] = useState(false);

  const palette = useMemo(() => getSensorPalette(profile.kind), [profile.kind]);

  const seriesConfig = useMemo<ChartConfig>(
    () => ({
      value: {
        label: profile.unit ? `${sensorLabel} (${profile.unit})` : sensorLabel,
        colors: { light: [palette.light], dark: [palette.dark] },
      },
      average: {
        label: profile.unit ? `میانگین (${profile.unit})` : "میانگین",
        colors: { light: [palette.light], dark: [palette.dark] },
      },
      state: {
        label: `${profile.inactiveLabel} / ${profile.activeLabel}`,
        colors: { light: [palette.light], dark: [palette.dark] },
      },
      count: {
        label: "تعداد فعال‌سازی",
        colors: { light: [palette.light], dark: [palette.dark] },
      },
    }),
    [
      palette.dark,
      palette.light,
      profile.activeLabel,
      profile.inactiveLabel,
      profile.unit,
      sensorLabel,
    ],
  );

  const gapCount = useMemo(
    () => (isDigital ? 0 : countTimelineGaps(points, GAP_BREAK_MS)),
    [isDigital, points],
  );

  const analogChartRows = useMemo<AnalogChartRow[]>(() => {
    if (isDigital || points.length === 0) return [];
    const sampled = downsampleSensorPoints(points, analogView === "points" ? 90 : 140);
    const rows: AnalogChartRow[] = [];

    for (let i = 0; i < sampled.length; i += 1) {
      const point = sampled[i];
      if (i > 0 && point.at - sampled[i - 1].at > GAP_BREAK_MS) {
        rows.push({
          label: `${TIME_FORMATTER.format((sampled[i - 1].at + point.at) / 2)}*`,
          value: null,
        });
      }
      rows.push({
        label: TIME_FORMATTER.format(point.at),
        value: Number(point.value.toFixed(profile.decimals)),
      });
    }

    return rows;
  }, [analogView, isDigital, points, profile.decimals]);

  const analogBarRows = useMemo<AnalogBarRow[]>(() => {
    if (isDigital || points.length === 0) return [];
    return buildAnalogAverageBuckets(points, windowStart, rangeSeconds, 10).map((b) => ({
      label: TIME_FORMATTER.format(b.startAt),
      average: Number(b.average.toFixed(profile.decimals)),
    }));
  }, [isDigital, points, profile.decimals, rangeSeconds, windowStart]);

  const digitalChartRows = useMemo<DigitalChartRow[]>(() => {
    if (!isDigital || points.length === 0) return [];
    const rows: DigitalChartRow[] = points.map((p) => ({
      label: TIME_FORMATTER.format(p.at),
      state: p.value >= 0.5 ? 1 : 0,
    }));
    const endAt = windowStart + rangeSeconds * 1000;
    const last = points[points.length - 1];
    if (last && last.at < endAt) {
      rows.push({
        label: TIME_FORMATTER.format(Math.min(endAt, Date.now())),
        state: last.value >= 0.5 ? 1 : 0,
      });
    }
    return rows;
  }, [isDigital, points, rangeSeconds, windowStart]);

  const digitalBarRows = useMemo<DigitalBarRow[]>(() => {
    if (!isDigital) return [];
    return bars.map((b) => ({
      label: TIME_FORMATTER.format(b.startAt),
      count: b.count,
    }));
  }, [bars, isDigital]);

  const recentRows = useMemo(() => {
    const start = Math.max(0, points.length - 15);
    const slice = points.slice(start).reverse();
    return slice.map((point, idx) => {
      const older = idx < slice.length - 1 ? slice[idx + 1] : start > 0 ? points[start - 1] : null;
      return {
        at: point.at,
        value: point.value,
        delta: older ? point.value - older.value : null,
        hasGapBefore: !isDigital && older !== null && point.at - older.at > GAP_BREAK_MS,
      };
    });
  }, [isDigital, points]);

  const hasChart = isDigital
    ? digitalView === "bars"
      ? digitalBarRows.some((b) => b.count > 0) || points.length >= 1
      : digitalChartRows.length >= 1
    : analogView === "bars"
      ? analogBarRows.length >= 1
      : analogChartRows.length >= 1;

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

  const chartSummary = isDigital
    ? `${sensorLabel}، ${rangeLabel}: ${trendText}.`
    : statistics
      ? `${sensorLabel}، ${rangeLabel} (n=${statistics.count}): کمینه ${formatSensorNumber(statistics.min, profile.decimals)} ${profile.unit}، میانگین ${formatSensorNumber(statistics.average, profile.decimals)} ${profile.unit}، بیشینه ${formatSensorNumber(statistics.max, profile.decimals)} ${profile.unit}. ${trendText}.`
      : `${sensorLabel}، ${rangeLabel}: داده کافی برای رسم نمودار نیست.`;

  return (
    <section
      aria-label={`نمودار ${sensorLabel} در بازه ${rangeLabel}`}
      className="@container/sensor-trend min-w-0 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid"
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="heading-panel">
              {isDigital ? "تحلیل رخدادها و خط زمانی" : "نمودار روند اندازه‌گیری"}
            </h2>
            <span className="rounded-full bg-bg-main px-2 py-0.5 text-[11px] font-medium tabular-nums text-text-secondary">
              {statistics ? `n = ${formatSensorNumber(statistics.count, 0)}` : "n = ۰"}
            </span>
            {gapCount > 0 && (
              <span className="rounded-full border border-warning/35 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning">
                {formatSensorNumber(gapCount, 0)} وقفه داده
              </span>
            )}
          </div>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs tabular-nums text-text-muted">
            {!isDigital && (
              <TrendIcon className={cn("size-3.5 shrink-0", trendTone(trend))} aria-hidden="true" />
            )}
            <span dir="auto" className="min-w-0 truncate">
              {trendText}
            </span>
          </p>
        </div>

        <fieldset className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border-color bg-bg-main p-0.5 text-[11px]">
          <legend className="sr-only">نحوه نمایش نمودار</legend>
          {isDigital ? (
            <>
              <button
                type="button"
                aria-pressed={digitalView === "step"}
                onClick={() => setDigitalView("step")}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors",
                  digitalView === "step"
                    ? "bg-card-bg-solid text-text-primary shadow-sm"
                    : "text-text-muted hover:text-text-primary",
                )}
              >
                خط زمانی
              </button>
              <button
                type="button"
                aria-pressed={digitalView === "bars"}
                onClick={() => setDigitalView("bars")}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors",
                  digitalView === "bars"
                    ? "bg-card-bg-solid text-text-primary shadow-sm"
                    : "text-text-muted hover:text-text-primary",
                )}
              >
                فراوانی
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-pressed={analogView === "area"}
                onClick={() => setAnalogView("area")}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors",
                  analogView === "area"
                    ? "bg-card-bg-solid text-text-primary shadow-sm"
                    : "text-text-muted hover:text-text-primary",
                )}
              >
                ناحیه‌ای
              </button>
              <button
                type="button"
                aria-pressed={analogView === "points"}
                onClick={() => setAnalogView("points")}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors",
                  analogView === "points"
                    ? "bg-card-bg-solid text-text-primary shadow-sm"
                    : "text-text-muted hover:text-text-primary",
                )}
              >
                نقاط فردی
              </button>
              <button
                type="button"
                aria-pressed={analogView === "bars"}
                onClick={() => setAnalogView("bars")}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors",
                  analogView === "bars"
                    ? "bg-card-bg-solid text-text-primary shadow-sm"
                    : "text-text-muted hover:text-text-primary",
                )}
              >
                میله‌ای
              </button>
            </>
          )}
        </fieldset>
      </header>

      {!isDigital && thresholdLines.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 px-4 text-[11px] text-text-secondary">
          <span className="text-text-muted">آستانه‌های ثبت‌شده:</span>
          {thresholdLines.map((line) => (
            <span
              key={`${line.kind}-${line.value}`}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium tabular-nums",
                line.kind === "max"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-warning/40 bg-warning/10 text-warning",
              )}
            >
              <span aria-hidden="true">{line.kind === "max" ? "▲" : "▼"}</span>
              {line.label}
              {profile.unit ? ` ${profile.unit}` : ""}
            </span>
          ))}
        </div>
      )}

      <div id={chartId} role="img" aria-label={chartSummary} className="mt-3 min-w-0 px-2 pb-2">
        {hasChart ? (
          <div dir="ltr" className="h-56 w-full min-w-0 @sm/sensor-trend:h-64">
            {isDigital ? (
              digitalView === "bars" ? (
                <EChartsBarChart
                  data={digitalBarRows}
                  config={seriesConfig}
                  xDataKey="label"
                  barRadius={8}
                  animation={chartAnimationsEnabled}
                  enableMaxValueHighlight
                  className="h-full w-full"
                >
                  <EChartsBarChart.Grid />
                  <EChartsBarChart.XAxis dataKey="label" hideDots />
                  <EChartsBarChart.YAxis hideDots />
                  <EChartsBarChart.Tooltip variant="frosted-glass" roundness="lg" />
                  <EChartsBarChart.Bar dataKey="count" variant="gradient" />
                </EChartsBarChart>
              ) : (
                <EChartsAreaChart
                  data={digitalChartRows}
                  config={seriesConfig}
                  xDataKey="label"
                  curveType="step"
                  animation={chartAnimationsEnabled}
                  className="h-full w-full"
                >
                  <EChartsAreaChart.Grid />
                  <EChartsAreaChart.XAxis dataKey="label" hideDots />
                  <EChartsAreaChart.YAxis
                    hideDots
                    tickFormatter={(v) =>
                      v >= 0.99 ? profile.activeLabel : v <= 0.01 ? profile.inactiveLabel : ""
                    }
                  />
                  <EChartsAreaChart.Tooltip variant="frosted-glass" roundness="lg" cursor />
                  <EChartsAreaChart.Area
                    dataKey="state"
                    variant="hatched"
                    strokeVariant="solid"
                    strokeWidth={2.2}
                  >
                    <EChartsAreaChart.Dot variant="border" />
                    <EChartsAreaChart.ActiveDot variant="colored-border" />
                  </EChartsAreaChart.Area>
                </EChartsAreaChart>
              )
            ) : analogView === "bars" ? (
              <EChartsBarChart
                data={analogBarRows}
                config={seriesConfig}
                xDataKey="label"
                barRadius={8}
                animation={chartAnimationsEnabled}
                enableMaxValueHighlight
                className="h-full w-full"
              >
                <EChartsBarChart.Grid />
                <EChartsBarChart.XAxis dataKey="label" hideDots />
                <EChartsBarChart.YAxis hideDots />
                <EChartsBarChart.Tooltip variant="frosted-glass" roundness="lg" />
                <EChartsBarChart.Bar dataKey="average" variant="hatched" />
              </EChartsBarChart>
            ) : analogView === "points" ? (
              <EChartsLineChart
                data={analogChartRows}
                config={seriesConfig}
                xDataKey="label"
                curveType="linear"
                animation={chartAnimationsEnabled}
                className="h-full w-full"
              >
                <EChartsLineChart.Grid />
                <EChartsLineChart.XAxis dataKey="label" hideDots />
                <EChartsLineChart.YAxis hideDots />
                <EChartsLineChart.Tooltip variant="frosted-glass" roundness="lg" cursor />
                <EChartsLineChart.Line
                  dataKey="value"
                  strokeVariant="solid"
                  strokeWidth={1.8}
                  connectNulls={false}
                >
                  <EChartsLineChart.Dot variant="border" />
                  <EChartsLineChart.ActiveDot variant="colored-border" />
                </EChartsLineChart.Line>
              </EChartsLineChart>
            ) : (
              <EChartsAreaChart
                data={analogChartRows}
                config={seriesConfig}
                xDataKey="label"
                curveType="monotone"
                animation={chartAnimationsEnabled}
                className="h-full w-full"
              >
                <EChartsAreaChart.Grid />
                <EChartsAreaChart.XAxis dataKey="label" hideDots />
                <EChartsAreaChart.YAxis hideDots />
                <EChartsAreaChart.Tooltip variant="frosted-glass" roundness="lg" cursor />
                <EChartsAreaChart.Area
                  dataKey="value"
                  variant="gradient"
                  strokeVariant="solid"
                  strokeWidth={2.2}
                  connectNulls={false}
                >
                  <EChartsAreaChart.ActiveDot variant="colored-border" />
                </EChartsAreaChart.Area>
              </EChartsAreaChart>
            )}
          </div>
        ) : (
          <div className="mx-2 flex h-48 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-color bg-bg-main/40 px-4 text-center @sm/sensor-trend:h-56">
            <p className="text-sm font-semibold text-text-primary">داده کافی برای نمودار نیست</p>
            <p className="max-w-xs text-xs leading-5 text-text-secondary">
              با اتصال برد (Local یا Online) و دریافت نخستین خوانش واقعی، نمودار EvilCharts و
              تاریخچه اینجا نمایش داده می‌شود.
            </p>
          </div>
        )}
      </div>

      {isDigital ? (
        <dl className="grid grid-cols-1 divide-y divide-border-color border-t border-border-color text-center @md/sensor-trend:grid-cols-3 @md/sensor-trend:divide-x @md/sensor-trend:divide-y-0">
          <div className="min-w-0 px-3 py-2.5">
            <dt className="truncate text-[11px] text-text-muted">تعداد فعال‌سازی</dt>
            <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-text-primary">
              {formatSensorNumber(digitalSummary?.activationCount ?? 0, 0)} بار
            </dd>
          </div>
          <div className="min-w-0 px-3 py-2.5">
            <dt className="truncate text-[11px] text-text-muted">مجموع زمان فعال</dt>
            <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-text-primary">
              {formatDurationCompact(digitalSummary?.activeDurationMs ?? 0)}
            </dd>
          </div>
          <div className="min-w-0 px-3 py-2.5">
            <dt className="truncate text-[11px] text-text-muted">تغییرات وضعیت</dt>
            <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-text-primary">
              {formatSensorNumber(digitalSummary?.transitionCount ?? 0, 0)} بار
            </dd>
          </div>
        </dl>
      ) : (
        <dl className="grid grid-cols-1 divide-y divide-border-color border-t border-border-color text-center [direction:ltr] @md/sensor-trend:grid-cols-3 @md/sensor-trend:divide-x @md/sensor-trend:divide-y-0">
          <div className="min-w-0 px-3 py-2.5">
            <dt className="truncate text-[11px] text-text-muted">کمینه</dt>
            <dd
              className="mt-0.5 truncate text-sm font-semibold tabular-nums text-text-primary"
              dir="ltr"
            >
              {statistics
                ? `${formatSensorNumber(statistics.min, profile.decimals)} ${profile.unit}`
                : "—"}
            </dd>
          </div>
          <div className="min-w-0 px-3 py-2.5">
            <dt className="truncate text-[11px] text-text-muted">میانگین</dt>
            <dd
              className="mt-0.5 truncate text-sm font-semibold tabular-nums text-text-primary"
              dir="ltr"
            >
              {statistics
                ? `${formatSensorNumber(statistics.average, profile.decimals)} ${profile.unit}`
                : "—"}
            </dd>
          </div>
          <div className="min-w-0 px-3 py-2.5">
            <dt className="truncate text-[11px] text-text-muted">بیشینه</dt>
            <dd
              className="mt-0.5 truncate text-sm font-semibold tabular-nums text-text-primary"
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
            className="flex min-h-10 w-full cursor-pointer items-center justify-between px-4 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            <span>
              {isDigital
                ? `جدول رخدادهای فردی (نمایش ${formatSensorNumber(recentRows.length, 0)} از ${formatSensorNumber(points.length, 0)})`
                : `جدول خوانش‌های فردی بدون نیاز به هاور (${formatSensorNumber(recentRows.length, 0)} از ${formatSensorNumber(points.length, 0)})`}
            </span>
            <ChevronDown
              className={cn("size-4 transition-transform duration-150", logOpen && "rotate-180")}
              aria-hidden="true"
            />
          </button>
          <div
            id={tableId}
            hidden={!logOpen}
            className="max-h-60 overflow-auto border-t border-border-color/60 px-4 py-2"
          >
            <table className="w-full text-start text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border-color text-[11px] text-text-muted">
                  <th className="py-1.5 text-start font-medium">زمان</th>
                  <th className="py-1.5 text-start font-medium">{isDigital ? "وضعیت" : "مقدار"}</th>
                  <th className="py-1.5 text-end font-medium">{isDigital ? "رویداد" : "تغییر"}</th>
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
                          "▲ فعال"
                        ) : row.delta < 0 ? (
                          "▼ غیرفعال"
                        ) : (
                          "ثابت"
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          {row.hasGapBefore && (
                            <span className="rounded bg-warning/15 px-1 text-[10px] text-warning">
                              وقفه
                            </span>
                          )}
                          {row.delta === null ? (
                            "—"
                          ) : (
                            <bdi dir="ltr">
                              {row.delta > 0 ? "+" : row.delta < 0 ? "−" : ""}
                              {formatSensorNumber(Math.abs(row.delta), profile.decimals)}
                            </bdi>
                          )}
                        </span>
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
          className="min-h-11 min-w-11 gap-1.5 px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <Download className="size-3.5" aria-hidden="true" />
          دریافت CSV
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onClear}
          disabled={!canClear}
          className="min-h-11 min-w-11 gap-1.5 px-2.5 text-xs text-text-secondary hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          پاک کردن تاریخچه
        </Button>
      </div>
    </section>
  );
});
