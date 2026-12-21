"use client";

import { LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { type ECharts, init, use } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  DEFAULT_CHART_MAX_POINTS,
  downsampleSensorPoints,
} from "@/features/iot/components/analytics/sensorAnalytics";

/* Only the modules this surface uses, so the ECharts import stays tree-shaken
   (the full bundle is several times larger). */
use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, SVGRenderer]);

/**
 * The payload ECharts hands a tooltip formatter.
 *
 * Tooltips are configured per series here (`trigger: "axis"`), so the formatter always receives
 * one entry for the hovered row; the value tuple is `[offsetSeconds, reading]`.
 */
type TooltipFormatterInput = TooltipParam | readonly TooltipParam[];

interface TooltipParam {
  value?: unknown;
}

/** Whether a value from ECharts' untyped tooltip payload is a finite numeric reading. */
function isNumericReading(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Reads the first tooltip entry's `[offset, reading]` pair, or nulls when it is not numeric. */
function readTooltipPoint(raw: TooltipFormatterInput): [number | null, number | null] {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const value = first?.value;

  if (!Array.isArray(value)) return [null, null];

  const offset = value[0];
  const reading = value[1];

  return [isNumericReading(offset) ? offset : null, isNumericReading(reading) ? reading : null];
}

export interface SensorChartPoint {
  at: number;
  value: number;
}

export interface UseSensorLineChartOptions {
  points: readonly SensorChartPoint[];
  /** Left edge of the window, in epoch ms; the plot starts here. */
  windowStart: number;
  windowSeconds: number;
  unit: string;
  label: string;
  thresholdLines: readonly { value: number; label: string }[];
  animationsEnabled: boolean;
}

const TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });
const VALUE_FORMATTER = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });
const MARKER_ATTR = "data-sensor-chart";
const MIN_TARGET_POINTS = 120;
const MAX_TARGET_POINTS = 180;

function formatAxis(seconds: number): string {
  const minutes = Math.round(seconds / 60);

  if (minutes < 60) return `${minutes}m`;

  const hours = minutes / 60;

  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

function resolveChartColor(container: HTMLElement, token: string, fallback: string): string {
  const cssColor = getComputedStyle(container).getPropertyValue(token).trim() || fallback;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return fallback;
  context.fillStyle = fallback;
  context.fillStyle = cssColor;
  return context.fillStyle;
}

function resolveTargetPoints(containerWidthPx: number): number {
  if (!Number.isFinite(containerWidthPx) || containerWidthPx <= 0) {
    return DEFAULT_CHART_MAX_POINTS;
  }

  return Math.max(MIN_TARGET_POINTS, Math.min(MAX_TARGET_POINTS, Math.round(containerWidthPx / 3)));
}

/**
 * Low-level ECharts adapter for the sensor history line.
 *
 * - SVG renderer: crisp at every DPR, no canvas re-allocation on resize.
 * - One instance per mount; live updates merge via `setOption` without ever
 *   disposing or rebuilding the chart DOM on new telemetry samples.
 * - Downsamples dense ranges with peak/valley-preserving bucketing sized to the
 *   measured plot width so waveforms stay exact while SVG stays 60FPS.
 */
export function useSensorLineChart({
  points,
  windowStart,
  windowSeconds,
  unit,
  label,
  thresholdLines,
  animationsEnabled,
}: UseSensorLineChartOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const markerId = useId();
  const [targetPoints, setTargetPoints] = useState(DEFAULT_CHART_MAX_POINTS);
  const latestDataOptionRef = useRef<Parameters<ECharts["setOption"]>[0]>({});

  const windowStartRef = useRef(windowStart);
  const unitRef = useRef(unit);
  windowStartRef.current = windowStart;
  unitRef.current = unit;

  const sampledPoints = useMemo(
    () => downsampleSensorPoints(points, targetPoints),
    [points, targetPoints],
  );

  const seriesData = useMemo(
    () => sampledPoints.map((point) => [(point.at - windowStart) / 1000, point.value]),
    [sampledPoints, windowStart],
  );

  const markLineData = useMemo(
    () => thresholdLines.map((line) => ({ yAxis: line.value, name: line.label })),
    [thresholdLines],
  );

  latestDataOptionRef.current = {
    animation: animationsEnabled,
    xAxis: { max: windowSeconds },
    series: [
      {
        id: "sensor-history-series",
        type: "line",
        name: label,
        data: seriesData,
        showSymbol: seriesData.length === 1,
        markLine: { data: markLineData },
      },
    ],
  };

  useEffect(() => {
    const container = containerRef.current;

    if (!container) return;

    let chart: ECharts | null = null;
    let resizeRafId: number | null = null;
    let disposed = false;

    const initializeChart = () => {
      if (disposed || chart || !container.isConnected) return;

      const width = container.clientWidth;
      const height = container.clientHeight;

      if (width <= 0 || height <= 0) return;

      chart = init(container, undefined, { renderer: "svg" });
      chartRef.current = chart;
      container.setAttribute(MARKER_ATTR, markerId);
      // Resolve CSS theme tokens to concrete colors before passing them to ECharts.
      const chartColors = {
        accent: resolveChartColor(container, "--accent3", "#ededed"),
        warning: resolveChartColor(container, "--warning", "#f59e0b"),
        border: resolveChartColor(container, "--border-color", "#27272a"),
        muted: resolveChartColor(container, "--text-muted", "#96969d"),
        primary: resolveChartColor(container, "--text-primary", "#ededed"),
        surface: resolveChartColor(container, "--card-bg-solid", "#19191b"),
      };

      chart.setOption({
        animation: false,
        animationDuration: 320,
        animationDurationUpdate: 160,
        animationEasing: "cubicOut",
        backgroundColor: "transparent",
        textStyle: { fontFamily: "inherit" },
        grid: { left: 4, right: 10, top: 12, bottom: 6, containLabel: true },
        tooltip: {
          trigger: "axis",
          confine: true,
          backgroundColor: chartColors.surface,
          borderColor: chartColors.border,
          borderWidth: 1,
          padding: [6, 9],
          textStyle: { color: chartColors.primary, fontSize: 12 },
          axisPointer: { type: "line", lineStyle: { color: chartColors.accent, width: 1 } },
          formatter: (raw: TooltipFormatterInput) => {
            const [offset, reading] = readTooltipPoint(raw);

            if (offset === null || reading === null) return "";

            return `<div style="display:flex;flex-direction:column;gap:1px;text-align:start">
              <span style="font-variant-numeric:tabular-nums;color:var(--text-secondary)">${TIME_FORMATTER.format(windowStartRef.current + offset * 1000)}</span>
              <span style="font-weight:600;font-variant-numeric:tabular-nums">${VALUE_FORMATTER.format(reading)} ${unitRef.current}</span>
            </div>`;
          },
        },
        xAxis: {
          type: "value",
          min: 0,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { color: chartColors.muted, fontSize: 10, formatter: formatAxis },
        },
        yAxis: {
          type: "value",
          scale: true,
          splitNumber: 3,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: chartColors.border, type: [3, 4] } },
          axisLabel: { color: chartColors.muted, fontSize: 10, margin: 8 },
        },
        series: [
          {
            id: "sensor-history-series",
            type: "line",
            name: label,
            showSymbol: false,
            symbolSize: 6,
            smooth: 0.15,
            lineStyle: { width: 2, color: chartColors.accent, cap: "round", join: "round" },
            itemStyle: { color: chartColors.accent },
            areaStyle: { color: chartColors.accent, opacity: 0.12 },
            emphasis: { disabled: true },
            markLine: {
              silent: true,
              symbol: "none",
              lineStyle: { type: [4, 4], width: 1, color: chartColors.warning },
              label: {
                position: "insideEndTop",
                color: chartColors.muted,
                fontSize: 10,
                formatter: "{b}",
              },
              data: [],
            },
          },
        ],
      });
      chart.setOption(latestDataOptionRef.current);
      chart.resize({ width, height, silent: true });
      setTargetPoints(resolveTargetPoints(width));
    };

    const scheduleResize = () => {
      if (disposed || resizeRafId !== null) return;

      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = null;
        initializeChart();

        const width = container.clientWidth;
        const height = container.clientHeight;

        if (!chart || width <= 0 || height <= 0) return;

        chart.resize({ width, height, silent: true });
        const nextTarget = resolveTargetPoints(width);
        setTargetPoints((previous) => (previous === nextTarget ? previous : nextTarget));
      });
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => scheduleResize())
        : null;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") scheduleResize();
    };

    initializeChart();
    resizeObserver?.observe(container);
    window.addEventListener("resize", scheduleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;

      if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);

      resizeObserver?.disconnect();
      window.removeEventListener("resize", scheduleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      chartRef.current = null;
      chart?.dispose();
      container.removeAttribute(MARKER_ATTR);
    };
  }, [markerId]);

  useEffect(() => {
    chartRef.current?.setOption(latestDataOptionRef.current);
  }, [animationsEnabled, label, markLineData, seriesData, windowSeconds]);

  return containerRef;
}
