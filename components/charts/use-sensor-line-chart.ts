"use client";

import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { type ECharts, init, use } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  DEFAULT_CHART_MAX_POINTS,
  downsampleSensorPoints,
} from "@/features/iot/components/analytics/sensorAnalytics";

use([LineChart, BarChart, GridComponent, TooltipComponent, MarkLineComponent, SVGRenderer]);

type TooltipFormatterInput = TooltipParam | readonly TooltipParam[];

interface TooltipParam {
  value?: unknown;
  name?: string;
}

function isNumericReading(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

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

export interface SensorChartThresholdLine {
  value: number;
  label: string;
  kind?: "min" | "max";
}

export interface SensorChartBarDatum {
  startAt: number;
  endAt: number;
  count: number;
}

export type SensorChartVariant = "analog_area" | "analog_points" | "digital_step" | "digital_bars";

export interface UseSensorLineChartOptions {
  points: readonly SensorChartPoint[];
  bars?: readonly SensorChartBarDatum[];
  variant?: SensorChartVariant;
  windowStart: number;
  windowSeconds: number;
  unit: string;
  label: string;
  activeLabel?: string;
  inactiveLabel?: string;
  thresholdLines: readonly SensorChartThresholdLine[];
  animationsEnabled: boolean;
  /** Change to re-resolve CSS theme variables when dark mode or accents update. */
  themeKey?: string;
}

const TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });
const VALUE_FORMATTER = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });
const MARKER_ATTR = "data-sensor-chart";
const MIN_TARGET_POINTS = 120;
const MAX_TARGET_POINTS = 180;
/** Break continuous analog lines across disconnected gaps longer than 5 minutes. */
const ANALOG_GAP_BREAK_MS = 5 * 60 * 1000;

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

function hexWithAlpha(color: string, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (match) {
    const hex = match[1];
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }
  const rgbMatch = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i.exec(color.trim());
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${safeAlpha})`;
  }
  return color;
}

function resolveTargetPoints(containerWidthPx: number): number {
  if (!Number.isFinite(containerWidthPx) || containerWidthPx <= 0) {
    return DEFAULT_CHART_MAX_POINTS;
  }

  return Math.max(MIN_TARGET_POINTS, Math.min(MAX_TARGET_POINTS, Math.round(containerWidthPx / 3)));
}

/**
 * Inserts explicit `null` breaks across missing-data windows so ECharts never fabricates
 * linear slopes through offline intervals (Iris improve-figure / colorblind-friendly).
 */
export function buildGapAwareSeriesData(
  points: readonly SensorChartPoint[],
  windowStart: number,
  gapBreakMs = ANALOG_GAP_BREAK_MS,
): Array<[number, number | null]> {
  const data: Array<[number, number | null]> = [];

  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (i > 0 && point.at - points[i - 1].at > gapBreakMs) {
      const gapMid = (points[i - 1].at + point.at) / 2;
      data.push([(gapMid - windowStart) / 1000, null]);
    }
    data.push([(point.at - windowStart) / 1000, point.value]);
  }

  return data;
}

/**
 * EvilCharts-inspired ECharts adapter supporting analog area/points curves,
 * digital step timelines, and event-density bar charts.
 *
 * Uses a callback ref so ECharts reliably mounts even when the plot element
 * renders conditionally after IndexedDB history hydrates.
 */
export function useSensorLineChart({
  points,
  bars = [],
  variant = "analog_area",
  windowStart,
  windowSeconds,
  unit,
  label,
  activeLabel = "فعال",
  inactiveLabel = "غیرفعال",
  thresholdLines,
  animationsEnabled,
  themeKey = "default",
}: UseSensorLineChartOptions) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const markerId = useId();
  const [targetPoints, setTargetPoints] = useState(DEFAULT_CHART_MAX_POINTS);

  const windowStartRef = useRef(windowStart);
  const unitRef = useRef(unit);
  const activeLabelRef = useRef(activeLabel);
  const inactiveLabelRef = useRef(inactiveLabel);
  windowStartRef.current = windowStart;
  unitRef.current = unit;
  activeLabelRef.current = activeLabel;
  inactiveLabelRef.current = inactiveLabel;

  const containerRefCallback = useCallback((node: HTMLDivElement | null) => {
    setContainer(node);
  }, []);

  const sampledPoints = useMemo(
    () =>
      variant === "analog_points"
        ? points.length <= 120
          ? points
          : downsampleSensorPoints(points, 120)
        : variant === "digital_step"
          ? points
          : downsampleSensorPoints(points, targetPoints),
    [points, targetPoints, variant],
  );

  const analogSeriesData = useMemo(
    () => buildGapAwareSeriesData(sampledPoints, windowStart),
    [sampledPoints, windowStart],
  );

  const digitalStepData = useMemo(() => {
    if (variant !== "digital_step") return [];
    const data = sampledPoints.map((p): [number, number] => [
      Math.max(0, (p.at - windowStart) / 1000),
      p.value >= 0.5 ? 1 : 0,
    ]);
    if (data.length > 0 && data[data.length - 1][0] < windowSeconds) {
      data.push([windowSeconds, data[data.length - 1][1]]);
    }
    return data;
  }, [sampledPoints, variant, windowSeconds, windowStart]);

  const barLabels = useMemo(() => bars.map((b) => TIME_FORMATTER.format(b.startAt)), [bars]);
  const barValues = useMemo(() => bars.map((b) => b.count), [bars]);

  const buildOption = useCallback(
    (node: HTMLElement): Parameters<ECharts["setOption"]>[0] => {
      // Theme token changes force option rebuild so SVG colors re-resolve cleanly.
      const _activeThemeKey = themeKey;
      void _activeThemeKey;
      const accent = resolveChartColor(node, "--accent3", "#ededed");
      const accent4 = resolveChartColor(node, "--accent4", "#60a5fa");
      const warning = resolveChartColor(node, "--warning", "#f59e0b");
      const destructive = resolveChartColor(node, "--destructive", "#ef4444");
      const success = resolveChartColor(node, "--success", "#22c55e");
      const border = resolveChartColor(node, "--border-color", "#27272a");
      const muted = resolveChartColor(node, "--text-muted", "#96969d");
      const primary = resolveChartColor(node, "--text-primary", "#ededed");
      const surface = resolveChartColor(node, "--card-bg-solid", "#19191b");

      if (variant === "digital_bars") {
        const peak = Math.max(0, ...barValues);
        return {
          animation: animationsEnabled,
          animationDuration: 280,
          backgroundColor: "transparent",
          textStyle: { fontFamily: "inherit" },
          grid: { left: 8, right: 12, top: 16, bottom: 8, containLabel: true },
          tooltip: {
            trigger: "axis",
            axisPointer: { type: "shadow" },
            confine: true,
            backgroundColor: surface,
            borderColor: border,
            borderWidth: 1,
            padding: [6, 10],
            textStyle: { color: primary, fontSize: 12 },
            formatter: (raw: TooltipFormatterInput) => {
              const first = Array.isArray(raw) ? raw[0] : raw;
              const rawVal = first?.value;
              const count = isNumericReading(rawVal) ? rawVal : 0;
              return `<div style="display:flex;flex-direction:column;gap:2px;text-align:start">
                <span style="color:${muted};font-size:11px">${first?.name ?? ""}</span>
                <span style="font-weight:600;font-variant-numeric:tabular-nums">${VALUE_FORMATTER.format(count)} رخداد</span>
              </div>`;
            },
          },
          xAxis: {
            type: "category",
            data: barLabels,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
              color: muted,
              fontSize: 10,
              interval: Math.max(0, Math.floor(bars.length / 5) - 1),
            },
          },
          yAxis: {
            type: "value",
            minInterval: 1,
            min: 0,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: border, type: [3, 4] } },
            axisLabel: { color: muted, fontSize: 10 },
          },
          series: [
            {
              id: "sensor-history-bars",
              type: "bar",
              name: label,
              barMaxWidth: 26,
              data: barValues.map((val) => ({
                value: val,
                itemStyle: {
                  color:
                    val > 0 && val === peak ? accent4 : hexWithAlpha(accent, val > 0 ? 0.8 : 0.25),
                  borderColor: val > 0 && val === peak ? primary : "transparent",
                  borderWidth: val > 0 && val === peak ? 1 : 0,
                  borderRadius: [6, 6, 2, 2],
                },
              })),
            },
          ],
        };
      }

      if (variant === "digital_step") {
        return {
          animation: animationsEnabled,
          animationDuration: 260,
          backgroundColor: "transparent",
          textStyle: { fontFamily: "inherit" },
          grid: { left: 8, right: 12, top: 18, bottom: 8, containLabel: true },
          tooltip: {
            trigger: "axis",
            confine: true,
            backgroundColor: surface,
            borderColor: border,
            borderWidth: 1,
            padding: [6, 10],
            textStyle: { color: primary, fontSize: 12 },
            axisPointer: { type: "line", lineStyle: { color: success, width: 1, type: [3, 3] } },
            formatter: (raw: TooltipFormatterInput) => {
              const [offset, reading] = readTooltipPoint(raw);
              if (offset === null || reading === null) return "";
              const stateText = reading >= 0.5 ? activeLabelRef.current : inactiveLabelRef.current;
              return `<div style="display:flex;flex-direction:column;gap:2px;text-align:start">
                <span style="color:${muted};font-size:11px;font-variant-numeric:tabular-nums">${TIME_FORMATTER.format(windowStartRef.current + offset * 1000)}</span>
                <span style="font-weight:600">${stateText}</span>
              </div>`;
            },
          },
          xAxis: {
            type: "value",
            min: 0,
            max: windowSeconds,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: { color: muted, fontSize: 10, formatter: formatAxis },
          },
          yAxis: {
            type: "value",
            min: -0.05,
            max: 1.15,
            interval: 1,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: border, type: [3, 4] } },
            axisLabel: {
              color: muted,
              fontSize: 10,
              margin: 8,
              formatter: (v: number) =>
                v === 1 ? activeLabelRef.current : v === 0 ? inactiveLabelRef.current : "",
            },
          },
          series: [
            {
              id: "sensor-history-step",
              type: "line",
              name: label,
              step: "end",
              showSymbol: digitalStepData.length <= 48,
              symbol: "circle",
              symbolSize: 6,
              data: digitalStepData,
              lineStyle: { width: 2.2, color: success, join: "round" },
              itemStyle: { color: success, borderColor: surface, borderWidth: 1.5 },
              areaStyle: {
                color: {
                  type: "linear",
                  x: 0,
                  y: 0,
                  x2: 0,
                  y2: 1,
                  colorStops: [
                    { offset: 0, color: hexWithAlpha(success, 0.28) },
                    { offset: 1, color: hexWithAlpha(success, 0.02) },
                  ],
                },
              },
            },
          ],
        };
      }

      const showIndividualDots = variant === "analog_points" || sampledPoints.length <= 24;

      const maxDash: [number, number] = [6, 4];
      const minDash: [number, number] = [2, 3];

      const markLineData = thresholdLines.map((line) => ({
        yAxis: line.value,
        name: line.label,
        lineStyle: {
          color: line.kind === "max" ? destructive : warning,
          type: line.kind === "max" ? maxDash : minDash,
          width: 1.5,
        },
        label: {
          color: line.kind === "max" ? destructive : warning,
          backgroundColor: hexWithAlpha(surface, 0.9),
          padding: [2, 4],
          borderRadius: 4,
          fontSize: 10,
          position: "insideEndTop" as const,
          formatter: "{b}",
        },
      }));

      return {
        animation: animationsEnabled,
        animationDuration: 300,
        animationDurationUpdate: 160,
        animationEasing: "cubicOut",
        backgroundColor: "transparent",
        textStyle: { fontFamily: "inherit" },
        grid: { left: 6, right: 12, top: 14, bottom: 8, containLabel: true },
        tooltip: {
          trigger: "axis",
          confine: true,
          backgroundColor: surface,
          borderColor: border,
          borderWidth: 1,
          padding: [6, 10],
          textStyle: { color: primary, fontSize: 12 },
          axisPointer: { type: "line", lineStyle: { color: accent, width: 1, type: [3, 3] } },
          formatter: (raw: TooltipFormatterInput) => {
            const [offset, reading] = readTooltipPoint(raw);
            if (offset === null || reading === null) return "";
            return `<div style="display:flex;flex-direction:column;gap:2px;text-align:start">
              <span style="font-variant-numeric:tabular-nums;color:${muted};font-size:11px">${TIME_FORMATTER.format(windowStartRef.current + offset * 1000)}</span>
              <span style="font-weight:600;font-variant-numeric:tabular-nums">${VALUE_FORMATTER.format(reading)} ${unitRef.current}</span>
            </div>`;
          },
        },
        xAxis: {
          type: "value",
          min: 0,
          max: windowSeconds,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { color: muted, fontSize: 10, formatter: formatAxis },
        },
        yAxis: {
          type: "value",
          scale: true,
          splitNumber: 3,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: border, type: [3, 4] } },
          axisLabel: { color: muted, fontSize: 10, margin: 8 },
        },
        series: [
          {
            id: "sensor-history-series",
            type: "line",
            name: label,
            connectNulls: false,
            data: analogSeriesData,
            showSymbol: showIndividualDots,
            symbol: "circle",
            symbolSize: variant === "analog_points" ? 6 : 5,
            smooth: variant === "analog_points" ? false : 0.18,
            lineStyle: {
              width: variant === "analog_points" ? 1.6 : 2.2,
              color: accent,
              cap: "round",
              join: "round",
            },
            itemStyle: {
              color: accent,
              borderColor: surface,
              borderWidth: 1.5,
            },
            areaStyle:
              variant === "analog_points"
                ? undefined
                : {
                    color: {
                      type: "linear",
                      x: 0,
                      y: 0,
                      x2: 0,
                      y2: 1,
                      colorStops: [
                        { offset: 0, color: hexWithAlpha(accent, 0.24) },
                        { offset: 1, color: hexWithAlpha(accent, 0.01) },
                      ],
                    },
                  },
            emphasis: {
              scale: true,
              focus: "series",
            },
            markLine: {
              silent: true,
              symbol: "none",
              data: markLineData,
            },
          },
        ],
      };
    },
    [
      analogSeriesData,
      animationsEnabled,
      barLabels,
      barValues,
      bars.length,
      digitalStepData,
      label,
      sampledPoints.length,
      themeKey,
      thresholdLines,
      variant,
      windowSeconds,
    ],
  );

  const buildOptionRef = useRef(buildOption);
  buildOptionRef.current = buildOption;

  useEffect(() => {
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
      chart.setOption(buildOptionRef.current(container), { notMerge: true });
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
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleResize) : null;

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
  }, [container, markerId]);

  useEffect(() => {
    if (!container || !chartRef.current) return;
    chartRef.current.setOption(buildOption(container), { notMerge: true });
  }, [buildOption, container]);

  return containerRefCallback;
}
