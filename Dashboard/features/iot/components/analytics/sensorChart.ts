import type { AnalogDisplay } from "@/features/iot/components/analog-display/resolveAnalogDisplay";
import type { DashboardChartColors } from "./useDashboardChartColors";

/**
 * Grid margins the sensor charts pin themselves to. Because the option builder
 * spreads `chartOptions` over its own grid/y-axis, publishing these numbers lets
 * threshold rules be positioned over the exact plot rectangle instead of guessed.
 */
export const SENSOR_CHART_GRID = Object.freeze({ left: 36, right: 12, top: 16, bottom: 26 });

export interface SensorChartThresholdLine {
  value: number;
  label: string;
  kind: "min" | "max";
  /** Distance from the top of the chart box, in percent. */
  topPercent: number;
}

/**
 * Pins the value axis to the sensor's own display range, so a chart cannot
 * silently rescale between readings and the threshold rules have a stable home.
 */
export function buildSensorChartOptions(
  display: AnalogDisplay,
  colors: DashboardChartColors,
  /** Sparklines keep the pinned scale but drop the tick labels they cannot fit. */
  { compact = false }: { compact?: boolean } = {},
): Record<string, unknown> {
  const grid = compact
    ? { left: 6, right: 6, top: 8, bottom: 18 }
    : {
        left: SENSOR_CHART_GRID.left,
        right: SENSOR_CHART_GRID.right,
        top: SENSOR_CHART_GRID.top,
        bottom: SENSOR_CHART_GRID.bottom,
      };

  return {
    textStyle: { fontFamily: colors.fontFamily },
    grid: { ...grid, containLabel: false },
    yAxis: {
      type: "value",
      min: display.min,
      max: display.max,
      splitNumber: 4,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: {
        show: true,
        lineStyle: { color: colors.border, type: [3, 3], width: 1 },
      },
      axisLabel: { show: !compact, color: colors.muted, fontSize: 10, margin: 8 },
    },
  };
}

/** Threshold rules as overlay lines, placed on the same scale as the pinned axis. */
export function buildSensorChartThresholds(
  display: AnalogDisplay,
  threshold: { min: number | null; max: number | null } | undefined,
  grid: { top: number; bottom: number } = SENSOR_CHART_GRID,
): SensorChartThresholdLine[] {
  const span = display.max - display.min;
  if (!threshold || span <= 0) return [];

  const lines: SensorChartThresholdLine[] = [];
  const plotHeight = 100 - grid.top - grid.bottom;

  const push = (value: number | null, kind: "min" | "max") => {
    if (value === null || !Number.isFinite(value)) return;
    if (value <= display.min || value >= display.max) return;
    const fraction = (value - display.min) / span;
    lines.push({
      value,
      kind,
      label: `${kind === "max" ? "حداکثر" : "حداقل"} ${display.format(value)}`,
      topPercent: grid.top + (1 - fraction) * plotHeight,
    });
  };

  push(threshold.max, "max");
  push(threshold.min, "min");

  return lines;
}
