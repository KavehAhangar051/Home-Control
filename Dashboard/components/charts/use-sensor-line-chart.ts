"use client";

import { LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { type ECharts, init, use } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useId, useRef } from "react";

/* Only the modules this surface uses, so the ECharts import stays tree-shaken
   (the full bundle is several times larger). */
use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, SVGRenderer]);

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

function formatAxis(seconds: number): string {
  const minutes = Math.round(seconds / 60);

  if (minutes < 60) return `${minutes}m`;

  const hours = minutes / 60;

  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

/**
 * Low-level ECharts adapter for the sensor history line.
 *
 * - SVG renderer: crisp at every DPR, no canvas re-allocation on resize.
 * - One instance per mount; data updates reuse it (`setOption` merge) so a new
 *   sample never rebuilds the chart or replays the intro animation.
 * - Resizes are coalesced by ECharts' own observer and the instance is
 *   disposed on unmount, which also releases its document-level listeners.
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

  useEffect(() => {
    const container = containerRef.current;

    if (!container) return;

    const chart = init(container, undefined, { renderer: "svg" });

    chartRef.current = chart;
    container.setAttribute(MARKER_ATTR, markerId);

    chart.setOption({
      animation: animationsEnabled,
      animationDuration: 380,
      animationEasing: "cubicOut",
      backgroundColor: "transparent",
      textStyle: { fontFamily: "inherit" },
      grid: { left: 4, right: 10, top: 12, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "var(--card-bg-solid)",
        borderColor: "var(--border-color)",
        borderWidth: 1,
        padding: [6, 9],
        textStyle: { color: "var(--text-primary)", fontSize: 12 },
        axisPointer: { type: "line", lineStyle: { color: "var(--accent3)", width: 1 } },
        formatter: (raw: unknown) => {
          const list = Array.isArray(raw) ? raw : [raw];
          const entry = list[0] as { value?: [number, number] } | undefined;
          const offset = entry?.value?.[0];
          const reading = entry?.value?.[1];

          if (typeof offset !== "number" || typeof reading !== "number") return "";

          return `<div style="display:flex;flex-direction:column;gap:1px;text-align:start">
            <span style="font-variant-numeric:tabular-nums;color:var(--text-secondary)">${TIME_FORMATTER.format(windowStart + offset * 1000)}</span>
            <span style="font-weight:600;font-variant-numeric:tabular-nums">${VALUE_FORMATTER.format(reading)} ${unit}</span>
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
        axisLabel: { color: "var(--text-muted)", fontSize: 10, formatter: formatAxis },
      },
      yAxis: {
        type: "value",
        scale: true,
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "var(--border-color)", type: [3, 4] } },
        axisLabel: { color: "var(--text-muted)", fontSize: 10, margin: 8 },
      },
      series: [
        {
          type: "line",
          name: label,
          showSymbol: false,
          symbolSize: 6,
          smooth: 0.15,
          sampling: "lttb",
          lineStyle: { width: 2, color: "var(--accent3)", cap: "round", join: "round" },
          itemStyle: { color: "var(--accent3)" },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "color-mix(in oklab, var(--accent3) 20%, transparent)" },
                { offset: 1, color: "color-mix(in oklab, var(--accent3) 0%, transparent)" },
              ],
            },
          },
          emphasis: { disabled: true },
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { type: [4, 4], width: 1, color: "var(--warning)" },
            label: {
              position: "insideEndTop",
              color: "var(--text-muted)",
              fontSize: 10,
              formatter: "{b}",
            },
            data: thresholdLines.map((line) => ({ yAxis: line.value, name: line.label })),
          },
        },
      ],
    });

    const resizeObserver = new ResizeObserver(() => chart.resize());

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chartRef.current = null;
      chart.dispose();
      container.removeAttribute(MARKER_ATTR);
    };
  }, [animationsEnabled, label, markerId, unit, windowSeconds, windowStart, thresholdLines]);

  useEffect(() => {
    const chart = chartRef.current;

    if (!chart) return;

    chart.setOption({
      series: [
        {
          data: points.map((point) => [(point.at - windowStart) / 1000, point.value]),
        },
      ],
    });
  }, [points, windowStart]);

  return containerRef;
}
