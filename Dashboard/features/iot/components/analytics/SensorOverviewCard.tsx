"use client";

import { memo, useMemo } from "react";
import {
  type ChartConfig,
  EChartsAreaChart,
} from "@/components/evilcharts/charts/echarts-area-chart";
import {
  Gauge,
  GaugeArc,
  GaugeDot,
  GaugeMarks,
  GaugeNeedle,
  GaugeTickFill,
  GaugeTicks,
  GaugeTrack,
  GaugeValue,
  GaugeZones,
  LinearGauge,
  type Zone,
} from "@/components/gauge";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import { downsampleSensorPoints, type SensorHistoryPoint } from "./sensorAnalytics";
import {
  formatProfileReading,
  formatSensorNumber,
  resolveGaugeToneColor,
  type SensorProfile,
} from "./sensorKind";
import type { DashboardChartColors } from "./useDashboardChartColors";

export interface SensorOverviewCardProps {
  sensorId: string;
  title: string;
  iconKey?: string;
  pin: string;
  profile: SensorProfile;
  value: number | null;
  points: readonly SensorHistoryPoint[];
  isOnline: boolean;
  colors: DashboardChartColors;
  animationsEnabled: boolean;
  onOpen: (sensorId: string) => void;
}

const TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", {
  hour: "2-digit",
  minute: "2-digit",
});

interface MiniRow extends Record<string, unknown> {
  label: string;
  value: number | null;
}

function buildZonesFromProfile(profile: SensorProfile): Zone[] {
  if (profile.analogRanges.length > 0) {
    const zones: Zone[] = [];
    for (let i = 0; i < profile.analogRanges.length; i += 1) {
      const range = profile.analogRanges[i];
      if (range.max <= profile.min || range.min >= profile.max) continue;
      zones.push({
        to: Math.min(profile.max, range.max),
        color: resolveGaugeToneColor(range.tone),
      });
    }
    return zones;
  }

  if (profile.kind === "lm35" && profile.gaugeCutoffs.length > 0) {
    const tones = ["var(--text-muted)", "var(--accent3)", "var(--warning)", "var(--destructive)"];
    const zones: Zone[] = profile.gaugeCutoffs
      .filter((c) => c > profile.min && c < profile.max)
      .map((cutoff, idx) => ({
        to: cutoff,
        color: tones[idx] ?? "var(--accent3)",
      }));
    zones.push({ to: profile.max, color: tones[zones.length] ?? "var(--success)" });
    return zones;
  }

  return [];
}

/**
 * Compact overview card shown inside the `همه` 2-column grid.
 * Mirrors the segment's own `displayMode`, angles, ticks, ranges, and calibration
 * using live dashboard theme tokens and real Gauge UI + EvilCharts primitives.
 */
export const SensorOverviewCard = memo(function SensorOverviewCard({
  sensorId,
  title,
  iconKey,
  pin,
  profile,
  value,
  points,
  isOnline,
  colors,
  animationsEnabled,
  onOpen,
}: SensorOverviewCardProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const animate = animationsEnabled && !dashboardReduced;
  const Icon = getSegmentIcon(iconKey);
  const isDigital = profile.category === "digital";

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
      if (!isDigital && i > 0 && point.at - sampled[i - 1].at > profile.gapThresholdMs) {
        rows.push({
          label: `${TIME_FORMATTER.format((sampled[i - 1].at + point.at) / 2)}*`,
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

  const zones = useMemo(() => buildZonesFromProfile(profile), [profile]);
  const transition = animate
    ? { type: "spring" as const, visualDuration: 0.45, bounce: 0.08 }
    : undefined;

  const statusLabel = isOnline ? "زنده" : points.length > 0 ? "تاریخچه" : "آفلاین";
  const readingText = formatProfileReading(profile, value);
  const showDial = !isDigital && profile.displayMode === "gauge";

  const marks = useMemo(() => {
    const values: number[] = [];
    if (profile.lowThreshold !== null && profile.lowThreshold > profile.min) {
      values.push(profile.lowThreshold);
    }
    if (profile.highThreshold !== null && profile.highThreshold < profile.max) {
      values.push(profile.highThreshold);
    }
    return values;
  }, [profile.highThreshold, profile.lowThreshold, profile.max, profile.min]);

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
            <p className="truncate text-[11px] text-text-muted">
              {profile.kindLabel} ·{" "}
              <bdi dir="ltr" className="font-sans tabular-nums">
                GPIO {pin}
              </bdi>
            </p>
          </div>
        </div>

        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
            isOnline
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
          <div className="w-28 shrink-0" dir="ltr">
            <Gauge
              fit="content"
              value={value ?? profile.min}
              min={profile.min}
              max={profile.max}
              startAngle={profile.gaugeStartAngle}
              endAngle={profile.gaugeEndAngle}
              radius={68}
              padding={20}
              transition={transition}
              aria-hidden="true"
            >
              {profile.kind === "ldr" ? (
                <GaugeTickFill
                  count={24}
                  length={6}
                  litLength={10}
                  width={2.5}
                  color="var(--accent3)"
                  dimColor="var(--muted)"
                  cap="round"
                />
              ) : (
                <>
                  <GaugeTrack width={10} color="var(--muted)" cap="round" />
                  {zones.length > 0 && (
                    <GaugeZones zones={zones} width={4} offset={-13} gap={1.5} cap="round" />
                  )}
                  <GaugeArc width={10} color="var(--accent3)" cap="round" />
                  {profile.kind === "lm35" ? (
                    <>
                      <GaugeTicks
                        count={Math.min(20, Math.max(4, Math.round(profile.gaugeTickCount / 3)))}
                        length={4}
                        width={1.2}
                        offset={zones.length > 0 ? -20 : -13}
                        color="var(--text-muted)"
                        opacity={0.45}
                      />
                      <GaugeNeedle
                        style="pointer"
                        length={0.76}
                        width={4}
                        tail={12}
                        gap={22}
                        color="var(--accent3)"
                      />
                    </>
                  ) : (
                    <GaugeDot radius={4} color="var(--foreground)" offset={0} />
                  )}
                </>
              )}
              <GaugeValue
                x={0}
                y={2}
                fontSize={profile.max >= 1000 ? 18 : 22}
                color="var(--foreground)"
                font="sans"
                weight="semibold"
                decimals={profile.decimals}
              />
            </Gauge>
          </div>

          <div className="min-w-0 flex-1 space-y-1 text-end">
            <p className="font-sans text-2xl font-bold tabular-nums text-text-primary" dir="ltr">
              {value === null ? "—" : formatSensorNumber(value, profile.decimals)}
              <span className="ms-1 text-xs font-medium text-text-muted">{profile.unit}</span>
            </p>
            <p className="font-sans text-[11px] tabular-nums text-text-muted" dir="ltr">
              {formatSensorNumber(profile.min, profile.decimals)} –{" "}
              {formatSensorNumber(profile.max, profile.decimals)} {profile.unit}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <p
              className={cn(
                "text-2xl font-bold tabular-nums",
                isDigital && value !== null && value >= 0.5 ? "text-success" : "text-text-primary",
              )}
              dir={isDigital ? "rtl" : "ltr"}
            >
              {isDigital
                ? readingText
                : value === null
                  ? "—"
                  : formatSensorNumber(value, profile.decimals)}
              {!isDigital && profile.unit && (
                <span className="ms-1 text-xs font-medium text-text-muted">{profile.unit}</span>
              )}
            </p>
            {!isDigital && (
              <span className="font-sans text-[11px] tabular-nums text-text-muted" dir="ltr">
                {formatSensorNumber(profile.min, profile.decimals)} –{" "}
                {formatSensorNumber(profile.max, profile.decimals)}
              </span>
            )}
          </div>

          {!isDigital && (
            <div dir="ltr" className="w-full">
              <LinearGauge
                value={value ?? profile.min}
                min={profile.min}
                max={profile.max}
                length={280}
                padding={{ top: 6, right: 6, bottom: 6, left: 6 }}
                transition={transition}
                aria-hidden="true"
              >
                <GaugeTrack width={8} color="var(--muted)" cap="round" />
                <GaugeArc width={8} color="var(--accent3)" cap="round" />
                {marks.length > 0 && (
                  <GaugeMarks values={marks} length={12} width={2} color="var(--warning)" />
                )}
              </LinearGauge>
            </div>
          )}
        </div>
      )}

      <div dir="ltr" className="h-28 w-full min-w-0 overflow-hidden rounded-xl bg-bg-main/40">
        {miniRows.length > 0 ? (
          <EChartsAreaChart
            data={miniRows}
            config={chartConfig}
            xDataKey="label"
            curveType={isDigital ? "step" : "monotone"}
            animation={false}
            chartOptions={{ textStyle: { fontFamily: colors.fontFamily } }}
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
        ) : (
          <div
            className="flex h-full items-center justify-center text-[11px] text-text-muted"
            dir="rtl"
          >
            بدون داده
          </div>
        )}
      </div>
    </button>
  );
});
