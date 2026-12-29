"use client";

import { memo, useMemo } from "react";
import {
  type ChartConfig,
  EChartsAreaChart,
} from "@/components/evilcharts/charts/echarts-area-chart";
import { AnalogDial } from "@/features/iot/components/analog-display/AnalogDial";
import { AnalogMeter } from "@/features/iot/components/analog-display/AnalogMeter";
import type { AnalogDisplay } from "@/features/iot/components/analog-display/resolveAnalogDisplay";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import { downsampleSensorPoints, type SensorHistoryPoint } from "./sensorAnalytics";
import { buildSensorChartOptions, buildSensorChartThresholds } from "./sensorChart";
import { formatProfileReading } from "./sensorKind";
import { createPersianDateTimeFormat } from "@/lib/localeFormat";
import type { SensorThreshold } from "./sensorThresholds";
import type { DashboardChartColors } from "./useDashboardChartColors";

export interface SensorOverviewCardProps {
  sensorId: string;
  title: string;
  iconKey?: string;
  pin: string;
  display: AnalogDisplay;
  value: number | null;
  points: readonly SensorHistoryPoint[];
  threshold?: SensorThreshold;
  isOnline: boolean;
  colors: DashboardChartColors;
  animationsEnabled: boolean;
  onOpen: (sensorId: string) => void;
}

const TIME_FORMATTER = createPersianDateTimeFormat({
  hour: "2-digit",
  minute: "2-digit",
});

const LIVE_GRACE_MS = 90_000;

interface MiniRow extends Record<string, unknown> {
  label: string;
  value: number | null;
}

/**
 * Sensor summary tile: one shared display model for the dial or meter, the
 * reading, and the sparkline scale, plus threshold rules drawn on the same axis.
 */
export const SensorOverviewCard = memo(function SensorOverviewCard({
  sensorId,
  title,
  iconKey,
  pin,
  display,
  value,
  points,
  threshold,
  isOnline,
  colors,
  animationsEnabled,
  onOpen,
}: SensorOverviewCardProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const animate = animationsEnabled && !dashboardReduced;
  const Icon = getSegmentIcon(iconKey);
  const profile = display.profile;
  const isDigital = profile.category === "digital";
  const hasReading = value !== null && Number.isFinite(value);

  const chartColor = isDigital ? colors.success : colors.accent;

  const chartConfig = useMemo<ChartConfig>(
    () => ({
      value: {
        label: title,
        colors: { light: [chartColor], dark: [chartColor] },
      },
    }),
    [chartColor, title],
  );

  const miniRows = useMemo<MiniRow[]>(() => {
    if (points.length === 0) return [];
    const sampled = downsampleSensorPoints(points, 36);
    const rows: MiniRow[] = [];

    for (let i = 0; i < sampled.length; i += 1) {
      const point = sampled[i];
      if (!point) continue;
      const prev = i > 0 ? sampled[i - 1] : undefined;
      if (!isDigital && prev && point.at - prev.at > profile.gapThresholdMs) {
        rows.push({
          label: `${TIME_FORMATTER.format((prev.at + point.at) / 2)}*`,
          value: null,
        });
      }
      rows.push({
        label: TIME_FORMATTER.format(point.at),
        value: isDigital
          ? point.value >= 0.5
            ? 1
            : 0
          : Number(point.value.toFixed(profile.decimals)),
      });
    }

    return rows;
  }, [isDigital, points, profile.decimals, profile.gapThresholdMs]);

  const newestAt = points[points.length - 1]?.at ?? null;
  const isFresh = isOnline && newestAt !== null && Date.now() - newestAt <= LIVE_GRACE_MS;
  const statusLabel = isFresh ? "زنده" : points.length > 0 ? "تاریخچه" : "آفلاین";

  const readingText = formatProfileReading(profile, value);
  const showDial = !isDigital && display.displayMode === "gauge";

  const chartOptions = useMemo(
    () => buildSensorChartOptions(display, colors, { compact: true }),
    [colors, display],
  );
  const thresholdLines = useMemo(
    () => (isDigital ? [] : buildSensorChartThresholds(display, threshold, { top: 8, bottom: 18 })),
    [display, isDigital, threshold],
  );

  return (
    <button
      type="button"
      onClick={() => onOpen(sensorId)}
      aria-label={`${title}: ${readingText}`}
      className="group flex min-w-0 flex-col gap-3 rounded-2xl border border-border-color bg-card-bg-solid p-4 text-start transition-colors duration-150 hover:border-accent3/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer"
    >
      <div className="flex w-full min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border-color bg-bg-main text-text-secondary transition-colors group-hover:text-accent3"
          >
            <Icon className="size-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-text-primary">{title}</p>
            <p className="truncate text-micro text-text-muted">
              {profile.kindLabel} ·{" "}
              <bdi dir="ltr" className="font-sans tabular-nums">
                GPIO {pin}
              </bdi>
            </p>
          </div>
        </div>

        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-nano font-medium",
            isFresh
              ? "border-success/35 bg-success/10 text-success"
              : "border-border-color bg-bg-main text-text-muted",
          )}
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {statusLabel}
        </span>
      </div>

      {showDial ? (
        <div className="flex items-center justify-between gap-3">
          <div className="w-28 shrink-0">
            <AnalogDial display={display} value={value} size="md" animationsEnabled={animate} />
          </div>

          <div className="min-w-0 flex-1 space-y-1 text-end">
            <p
              className={cn(
                "font-sans text-2xl font-bold tabular-nums",
                hasReading ? "text-text-primary" : "text-text-muted",
              )}
              dir="ltr"
            >
              {display.format(value)}
              <span className="ms-1 text-xs font-medium text-text-muted">{display.unit}</span>
            </p>
            <p className="font-sans text-micro tabular-nums text-text-muted" dir="ltr">
              {display.spanText}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <p
              className={cn(
                "text-2xl font-bold tabular-nums",
                isDigital && hasReading && value >= 0.5
                  ? "text-success"
                  : hasReading
                    ? "text-text-primary"
                    : "text-text-muted",
              )}
              dir={isDigital ? "rtl" : "ltr"}
            >
              {isDigital ? readingText : hasReading ? display.format(value) : "—"}
              {!isDigital && (
                <span className="ms-1 text-xs font-medium text-text-muted">{display.unit}</span>
              )}
            </p>
            {!isDigital && (
              <span className="font-sans text-micro tabular-nums text-text-muted" dir="ltr">
                {display.spanText}
              </span>
            )}
          </div>

          {!isDigital && (
            <AnalogMeter
              display={display}
              value={value}
              thickness={8}
              animationsEnabled={animate}
            />
          )}
        </div>
      )}

      <div
        dir="ltr"
        className="relative h-24 w-full min-w-0 overflow-hidden rounded-xl bg-bg-main/40"
      >
        {miniRows.length > 0 ? (
          <>
            <EChartsAreaChart
              data={miniRows}
              config={chartConfig}
              xDataKey="label"
              curveType={isDigital ? "step" : "monotone"}
              animation={false}
              chartOptions={
                isDigital ? { textStyle: { fontFamily: colors.fontFamily } } : chartOptions
              }
              className="h-full w-full"
            >
              <EChartsAreaChart.Grid />
              <EChartsAreaChart.XAxis dataKey="label" hideDots />
              <EChartsAreaChart.Area
                dataKey="value"
                variant={isDigital ? "hatched" : "gradient"}
                strokeVariant="solid"
                strokeWidth={1.8}
                connectNulls={false}
              />
            </EChartsAreaChart>
            {thresholdLines.map((line) => (
              <span
                key={line.kind}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 border-t border-dashed border-warning/70"
                style={{ top: `${line.topPercent}%`, left: 6, right: 6 }}
              />
            ))}
          </>
        ) : (
          <div
            className="flex h-full items-center justify-center text-micro text-text-muted"
            dir="rtl"
          >
            بدون داده
          </div>
        )}
      </div>
    </button>
  );
});
