"use client";

import type {
  CLSMetricWithAttribution,
  FCPMetricWithAttribution,
  INPMetricWithAttribution,
  LCPMetricWithAttribution,
  TTFBMetricWithAttribution,
} from "web-vitals/attribution";

export type WebVitalName = "LCP" | "INP" | "CLS" | "FCP" | "TTFB";
export type WebVitalRating = "good" | "needs-improvement" | "poor";

export interface WebVitalRecord {
  name: WebVitalName;
  value: number;
  delta: number;
  rating: WebVitalRating;
  navigationType: string;
  target: string | null;
  detail: string | null;
  updatedAt: number;
}

export interface WebVitalsSnapshot {
  active: boolean;
  metrics: Record<WebVitalName, WebVitalRecord | null>;
  updatedAt: number;
}

type WebVitalsListener = (snapshot: WebVitalsSnapshot) => void;

const EMPTY_METRICS: Record<WebVitalName, WebVitalRecord | null> = {
  LCP: null,
  INP: null,
  CLS: null,
  FCP: null,
  TTFB: null,
};

let isStarted = false;
let isStarting = false;
let snapshot: WebVitalsSnapshot = {
  active: false,
  metrics: { ...EMPTY_METRICS },
  updatedAt: 0,
};

const listeners = new Set<WebVitalsListener>();

function roundMetric(name: WebVitalName, value: number): number {
  if (!Number.isFinite(value)) return 0;

  if (name === "CLS") return Math.round(value * 10000) / 10000;

  return Math.round(value * 10) / 10;
}

function formatMs(value: number | undefined): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;

  return `${Math.round(value)}ms`;
}

function truncateTarget(raw: string | undefined): string | null {
  if (!raw) return null;

  const trimmed = raw.trim();

  if (!trimmed) return null;

  return trimmed.length > 72 ? `${trimmed.slice(0, 69)}…` : trimmed;
}

function cloneSnapshot(): WebVitalsSnapshot {
  return {
    active: snapshot.active,
    metrics: {
      LCP: snapshot.metrics.LCP ? { ...snapshot.metrics.LCP } : null,
      INP: snapshot.metrics.INP ? { ...snapshot.metrics.INP } : null,
      CLS: snapshot.metrics.CLS ? { ...snapshot.metrics.CLS } : null,
      FCP: snapshot.metrics.FCP ? { ...snapshot.metrics.FCP } : null,
      TTFB: snapshot.metrics.TTFB ? { ...snapshot.metrics.TTFB } : null,
    },
    updatedAt: snapshot.updatedAt,
  };
}

function emit(): void {
  const current = cloneSnapshot();

  for (const listener of listeners) {
    listener(current);
  }
}

function recordMetric(record: WebVitalRecord): void {
  snapshot = {
    active: true,
    metrics: {
      ...snapshot.metrics,
      [record.name]: record,
    },
    updatedAt: record.updatedAt,
  };
  emit();
}

function handleLCP(metric: LCPMetricWithAttribution): void {
  const { attribution } = metric;
  const parts = [
    attribution.timeToFirstByte > 0 ? `TTFB ${formatMs(attribution.timeToFirstByte)}` : null,
    attribution.resourceLoadDuration > 0
      ? `Load ${formatMs(attribution.resourceLoadDuration)}`
      : null,
    attribution.elementRenderDelay > 0
      ? `Render ${formatMs(attribution.elementRenderDelay)}`
      : null,
  ].filter(Boolean);

  recordMetric({
    name: "LCP",
    value: roundMetric("LCP", metric.value),
    delta: roundMetric("LCP", metric.delta),
    rating: metric.rating,
    navigationType: metric.navigationType,
    target: truncateTarget(attribution.target ?? attribution.url),
    detail: parts.length > 0 ? parts.join(" · ") : null,
    updatedAt: Date.now(),
  });
}

function handleINP(metric: INPMetricWithAttribution): void {
  const { attribution } = metric;
  const parts = [
    `Input ${formatMs(attribution.inputDelay) ?? "0ms"}`,
    `Work ${formatMs(attribution.processingDuration) ?? "0ms"}`,
    `Paint ${formatMs(attribution.presentationDelay) ?? "0ms"}`,
  ];

  recordMetric({
    name: "INP",
    value: roundMetric("INP", metric.value),
    delta: roundMetric("INP", metric.delta),
    rating: metric.rating,
    navigationType: metric.navigationType,
    target: truncateTarget(attribution.interactionTarget),
    detail: parts.join(" · "),
    updatedAt: Date.now(),
  });
}

function handleCLS(metric: CLSMetricWithAttribution): void {
  const { attribution } = metric;
  const detail =
    typeof attribution.largestShiftValue === "number" && attribution.largestShiftValue > 0
      ? `Max shift ${roundMetric("CLS", attribution.largestShiftValue)}`
      : (attribution.loadState ?? null);

  recordMetric({
    name: "CLS",
    value: roundMetric("CLS", metric.value),
    delta: roundMetric("CLS", metric.delta),
    rating: metric.rating,
    navigationType: metric.navigationType,
    target: truncateTarget(attribution.largestShiftTarget),
    detail,
    updatedAt: Date.now(),
  });
}

function handleFCP(metric: FCPMetricWithAttribution): void {
  const { attribution } = metric;
  const parts = [
    `TTFB ${formatMs(attribution.timeToFirstByte) ?? "0ms"}`,
    `Paint ${formatMs(attribution.firstByteToFCP) ?? "0ms"}`,
  ];

  recordMetric({
    name: "FCP",
    value: roundMetric("FCP", metric.value),
    delta: roundMetric("FCP", metric.delta),
    rating: metric.rating,
    navigationType: metric.navigationType,
    target: attribution.loadState ?? null,
    detail: parts.join(" · "),
    updatedAt: Date.now(),
  });
}

function handleTTFB(metric: TTFBMetricWithAttribution): void {
  const { attribution } = metric;
  const parts = [
    attribution.dnsDuration > 0 ? `DNS ${formatMs(attribution.dnsDuration)}` : null,
    attribution.connectionDuration > 0 ? `Conn ${formatMs(attribution.connectionDuration)}` : null,
    attribution.requestDuration > 0 ? `Req ${formatMs(attribution.requestDuration)}` : null,
  ].filter(Boolean);

  recordMetric({
    name: "TTFB",
    value: roundMetric("TTFB", metric.value),
    delta: roundMetric("TTFB", metric.delta),
    rating: metric.rating,
    navigationType: metric.navigationType,
    target: null,
    detail: parts.length > 0 ? parts.join(" · ") : null,
    updatedAt: Date.now(),
  });
}

/**
 * Lazily boots the official `web-vitals/attribution` observers once per browser session
 * so initial paint pays zero bundle cost unless diagnostics or optimization tools are active.
 */
export function startWebVitalsMonitor(): void {
  if (typeof window === "undefined" || isStarted || isStarting) return;

  isStarting = true;

  void import("web-vitals/attribution")
    .then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      isStarted = true;
      isStarting = false;
      snapshot = {
        ...snapshot,
        active: true,
        updatedAt: Date.now(),
      };
      emit();

      onLCP(handleLCP, { reportAllChanges: true });
      onINP(handleINP, { reportAllChanges: true });
      onCLS(handleCLS, { reportAllChanges: true });
      onFCP(handleFCP, { reportAllChanges: true });
      onTTFB(handleTTFB, { reportAllChanges: true });
    })
    .catch(() => {
      isStarting = false;
    });
}

export function getWebVitalsSnapshot(): WebVitalsSnapshot {
  return cloneSnapshot();
}

export function resetWebVitalsSnapshot(): void {
  snapshot = {
    active: isStarted,
    metrics: { ...EMPTY_METRICS },
    updatedAt: Date.now(),
  };
  emit();
}

export function subscribeWebVitals(listener: WebVitalsListener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
