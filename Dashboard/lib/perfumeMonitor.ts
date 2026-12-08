"use client";

import type {
  IAnalyticsTrackerOptions,
  INavigatorInfo,
  IPerfumeNavigationTiming,
  IPerfumeNetworkInformation,
  IVitalsScore,
} from "perfume.js";

export interface PerfumeMetricEntry {
  name: string;
  value: number;
  rating: IVitalsScore;
  navigationType: string | null;
  timestamp: number;
}

export interface PerfumeCustomMeasure {
  name: string;
  durationMs: number;
  rating: IVitalsScore;
  timestamp: number;
}

export interface PerfumeStorageEstimate {
  usageMb: number | null;
  quotaMb: number | null;
}

export interface PerfumeSnapshot {
  active: boolean;
  navigatorInfo: INavigatorInfo | null;
  navigationTiming: IPerfumeNavigationTiming | null;
  networkInfo: IPerfumeNetworkInformation | null;
  storageEstimate: PerfumeStorageEstimate | null;
  metrics: PerfumeMetricEntry[];
  customMeasures: PerfumeCustomMeasure[];
  updatedAt: number;
}

type PerfumeModule = typeof import("perfume.js");

const MAX_METRIC_ENTRIES = 16;
const MAX_CUSTOM_MEASURES = 12;

let perfumeModule: PerfumeModule | null = null;
let isStarted = false;
let isStarting = false;

let snapshot: PerfumeSnapshot = {
  active: false,
  navigatorInfo: null,
  navigationTiming: null,
  networkInfo: null,
  storageEstimate: null,
  metrics: [],
  customMeasures: [],
  updatedAt: 0,
};

function roundValue(value: number): number {
  if (!Number.isFinite(value)) return 0;

  return Math.round(value * 100) / 100;
}

function isNavigationTiming(value: object): value is IPerfumeNavigationTiming {
  return (
    "timeToFirstByte" in value &&
    Number.isFinite(value.timeToFirstByte) &&
    "totalTime" in value &&
    Number.isFinite(value.totalTime)
  );
}

function isNetworkInformation(value: object): value is IPerfumeNetworkInformation {
  return (
    "effectiveType" in value &&
    ["slow-2g", "2g", "3g", "4g", "unknown"].includes(String(value.effectiveType))
  );
}

function readStorageEstimate(value: object): PerfumeStorageEstimate {
  const entries = Object.entries(value);
  const usageValue = entries.find(([key]) => key === "usage")?.[1];
  const quotaValue = entries.find(([key]) => key === "quota")?.[1];
  const usage = Number(usageValue);
  const quota = Number(quotaValue);

  return {
    usageMb: Number.isFinite(usage) ? roundValue(usage / (1024 * 1024)) : null,
    quotaMb: Number.isFinite(quota) ? roundValue(quota / (1024 * 1024)) : null,
  };
}

function cloneSnapshot(): PerfumeSnapshot {
  return {
    active: snapshot.active,
    navigatorInfo: snapshot.navigatorInfo ? { ...snapshot.navigatorInfo } : null,
    navigationTiming: snapshot.navigationTiming ? { ...snapshot.navigationTiming } : null,
    networkInfo: snapshot.networkInfo ? { ...snapshot.networkInfo } : null,
    storageEstimate: snapshot.storageEstimate ? { ...snapshot.storageEstimate } : null,
    metrics: snapshot.metrics.map((item) => ({ ...item })),
    customMeasures: snapshot.customMeasures.map((item) => ({ ...item })),
    updatedAt: snapshot.updatedAt,
  };
}

function handleAnalytics(options: IAnalyticsTrackerOptions): void {
  const { metricName, data, rating, navigatorInformation, navigationType } = options;
  const now = Date.now();

  const nextNavigatorInfo = navigatorInformation
    ? { ...navigatorInformation }
    : snapshot.navigatorInfo;

  if (metricName === "navigationTiming" && data instanceof Object && isNavigationTiming(data)) {
    snapshot = {
      ...snapshot,
      active: true,
      navigatorInfo: nextNavigatorInfo,
      navigationTiming: data,
      updatedAt: now,
    };

    return;
  }

  if (metricName === "networkInformation" && data instanceof Object && isNetworkInformation(data)) {
    snapshot = {
      ...snapshot,
      active: true,
      navigatorInfo: nextNavigatorInfo,
      networkInfo: data,
      updatedAt: now,
    };

    return;
  }

  if (metricName === "storageEstimate" && data instanceof Object) {
    const storageEstimate = readStorageEstimate(data);

    snapshot = {
      ...snapshot,
      active: true,
      navigatorInfo: nextNavigatorInfo,
      storageEstimate,
      updatedAt: now,
    };

    return;
  }

  const numericData = Number.isFinite(data) ? Number(data) : null;

  if (numericData !== null) {
    const value = roundValue(numericData);
    const isCustomMark = metricName.startsWith("dashboard_");

    if (isCustomMark) {
      const nextCustom = [
        {
          name: metricName,
          durationMs: value,
          rating: rating ?? null,
          timestamp: now,
        },
        ...snapshot.customMeasures,
      ].slice(0, MAX_CUSTOM_MEASURES);

      snapshot = {
        ...snapshot,
        active: true,
        navigatorInfo: nextNavigatorInfo,
        customMeasures: nextCustom,
        updatedAt: now,
      };

      return;
    }

    const filtered = snapshot.metrics.filter((item) => item.name !== metricName);

    const nextMetrics = [
      {
        name: metricName,
        value,
        rating: rating ?? null,
        navigationType: navigationType ?? null,
        timestamp: now,
      },
      ...filtered,
    ].slice(0, MAX_METRIC_ENTRIES);

    snapshot = {
      ...snapshot,
      active: true,
      navigatorInfo: nextNavigatorInfo,
      metrics: nextMetrics,
      updatedAt: now,
    };
  }
}

/**
 * Lazily initializes Perfume.js RUM telemetry once per session.
 * Collects navigation timing, network/device capability info, and custom User Timing marks.
 */
export function startPerfumeMonitor(): void {
  if (typeof window === "undefined" || isStarted || isStarting) return;

  isStarting = true;

  void import("perfume.js")
    .then((mod) => {
      perfumeModule = mod;
      isStarted = true;
      isStarting = false;
      mod.initPerfume({
        resourceTiming: true,
        elementTiming: false,
        maxMeasureTime: 30_000,
        analyticsTracker: handleAnalytics,
      });
      snapshot = {
        ...snapshot,
        active: true,
        updatedAt: Date.now(),
      };
    })
    .catch(() => {
      isStarting = false;
    });
}

export function startPerfumeMark(markName: string): void {
  if (!perfumeModule) return;

  try {
    perfumeModule.start(markName);
  } catch {
    // Ignore unsupported Performance.mark environments.
  }
}

export function endPerfumeMark(markName: string): void {
  if (!perfumeModule) return;

  try {
    perfumeModule.end(markName);
  } catch {
    // Ignore missing start marks.
  }
}

/**
 * Executes a real animation-frame roundtrip measured through Perfume.js start/end marks
 * and triggers Perfume.js NTBT tracking for developer profiling.
 */
export function runPerfumeSelfProbe(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();

  startPerfumeMonitor();

  return new Promise((resolve) => {
    const run = () => {
      const mod = perfumeModule;

      if (!mod) {
        resolve();

        return;
      }

      const markName = `dashboard_frame_probe_${Date.now() % 10000}`;

      try {
        mod.start(markName);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            try {
              mod.end(markName);
              mod.markNTBT();
            } catch {
              // Ignore measure failures on backgrounded tabs.
            }

            resolve();
          });
        });
      } catch {
        resolve();
      }
    };

    if (perfumeModule) {
      run();
    } else {
      window.setTimeout(run, 120);
    }
  });
}

export function getPerfumeSnapshot(): PerfumeSnapshot {
  return cloneSnapshot();
}

export function resetPerfumeSnapshot(): void {
  snapshot = {
    active: isStarted,
    navigatorInfo: snapshot.navigatorInfo,
    navigationTiming: snapshot.navigationTiming,
    networkInfo: snapshot.networkInfo,
    storageEstimate: snapshot.storageEstimate,
    metrics: [],
    customMeasures: [],
    updatedAt: Date.now(),
  };
}
