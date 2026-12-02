"use client";

import { useEffect } from "react";
import { debugLog } from "@/lib/debug";

export interface DashboardPerfSnapshot {
  /** Largest Contentful Paint (ms) if reported by the browser. */
  lcpMs: number | null;
  /** Cumulative Layout Shift score (excluding input-driven shifts). */
  cls: number;
  /** Worst observed event interaction latency (INP approximation, ms). */
  inpWorstMs: number | null;
  /** Total count of observed interaction events with duration > 0. */
  interactionCount: number;
  /** Count of Long Animation Frames (> 50ms) reported by the browser. */
  loafCount: number;
  /** Count of Long Tasks (> 50ms) reported by browsers supporting the Long Tasks API. */
  longTaskCount: number;
  /** Worst observed Long Task duration (ms). */
  longTaskWorstMs: number | null;
  /** Sum of each Long Task duration beyond its first 50ms (not the official TBT metric). */
  longTaskTotalBlockingMs: number;
  /** Worst Long Animation Frame duration (ms). */
  loafWorstMs: number | null;
  /** Total Long Animation Frame blocking duration (ms). */
  loafTotalBlockingMs: number;
  /** Supported PerformanceObserver entry types active in this session. */
  supportedTypes: string[];
  /** Timestamp (ms since epoch) of the most recent metric update. */
  updatedAt: number;
}

export interface DashboardPerfHandle {
  getReport: () => DashboardPerfSnapshot;
  reset: () => void;
}

declare global {
  interface Window {
    __dashboardPerf?: DashboardPerfHandle;
  }
}

interface LayoutShiftEntry extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}

interface LongAnimationFrameEntry extends PerformanceEntry {
  blockingDuration?: number;
}

interface EventPerformanceObserverInit extends PerformanceObserverInit {
  durationThreshold: number;
}

interface EventTimingEntry extends PerformanceEntry {
  interactionId?: number;
}

function isLayoutShiftEntry(entry: PerformanceEntry): entry is LayoutShiftEntry {
  return (
    entry.entryType === "layout-shift" &&
    "value" in entry &&
    typeof entry.value === "number" &&
    "hadRecentInput" in entry &&
    typeof entry.hadRecentInput === "boolean"
  );
}

function isEventTimingEntry(entry: PerformanceEntry): entry is EventTimingEntry {
  return (
    entry.entryType === "event" &&
    "interactionId" in entry &&
    typeof entry.interactionId === "number"
  );
}

function isLongAnimationFrameEntry(entry: PerformanceEntry): entry is LongAnimationFrameEntry {
  return (
    entry.entryType === "long-animation-frame" &&
    (!("blockingDuration" in entry) || typeof entry.blockingDuration === "number")
  );
}

function createInitialSnapshot(supportedTypes: string[]): DashboardPerfSnapshot {
  return {
    lcpMs: null,
    cls: 0,
    inpWorstMs: null,
    interactionCount: 0,
    loafCount: 0,
    longTaskCount: 0,
    longTaskWorstMs: null,
    longTaskTotalBlockingMs: 0,
    loafWorstMs: null,
    loafTotalBlockingMs: 0,
    supportedTypes,
    updatedAt: Date.now(),
  };
}

function shouldAutoEnablePerfObservers(): boolean {
  if (process.env.NODE_ENV !== "production") return true;

  try {
    if (window.location.search.includes("diagnostics=1")) return true;

    if (window.localStorage.getItem("dashboard_perf_diagnostics") === "1") return true;
  } catch {
    // Ignore storage access failures in restricted environments
  }

  return false;
}

/**
 * Headless runtime PerformanceObserver (LoAF, INP/Event Timing, LCP, CLS).
 * Zero DOM/UI overhead — auto-attaches in dev or diagnostics mode and starts lazily
 * on demand if `window.__dashboardPerf.getReport()` is queried in production.
 */
export function usePerfObserver(): void {
  useEffect(() => {
    if (typeof window === "undefined" || typeof PerformanceObserver === "undefined") return;

    const supported = Array.isArray(PerformanceObserver.supportedEntryTypes)
      ? PerformanceObserver.supportedEntryTypes
      : [];

    const activeTypes: string[] = [];
    const observers: PerformanceObserver[] = [];
    let snapshot = createInitialSnapshot(activeTypes);
    let started = false;

    const observeType = (
      type: string,
      options: PerformanceObserverInit,
      onEntries: (entries: readonly PerformanceEntry[]) => void,
    ) => {
      if (!supported.includes(type)) return;

      try {
        const observer = new PerformanceObserver((list) => {
          onEntries(list.getEntries());
        });

        observer.observe(options);
        observers.push(observer);
        activeTypes.push(type);
      } catch {
        // Ignore unsupported observer option combinations in older engines
      }
    };

    const startObservers = () => {
      if (started) return;
      started = true;

      observeType(
        "largest-contentful-paint",
        { type: "largest-contentful-paint", buffered: true },
        (entries) => {
          const last = entries[entries.length - 1];

          if (!last) return;

          snapshot.lcpMs = Math.round(last.startTime * 10) / 10;
          snapshot.updatedAt = Date.now();
        },
      );

      observeType("layout-shift", { type: "layout-shift", buffered: true }, (entries) => {
        for (const entry of entries) {
          if (!isLayoutShiftEntry(entry)) continue;

          if (!entry.hadRecentInput) {
            snapshot.cls = Math.round((snapshot.cls + entry.value) * 10000) / 10000;
            snapshot.updatedAt = Date.now();
          }
        }
      });

      const eventObserverOptions: EventPerformanceObserverInit = {
        type: "event",
        buffered: true,
        durationThreshold: 16,
      };

      observeType("event", eventObserverOptions, (entries) => {
        for (const entry of entries) {
          if (!isEventTimingEntry(entry) || !entry.interactionId) continue;

          const duration = Math.round(entry.duration * 10) / 10;
          snapshot.interactionCount += 1;

          if (snapshot.inpWorstMs === null || duration > snapshot.inpWorstMs) {
            snapshot.inpWorstMs = duration;
          }

          snapshot.updatedAt = Date.now();
        }
      });

      observeType("longtask", { type: "longtask", buffered: true }, (entries) => {
        for (const entry of entries) {
          const duration = Math.round(entry.duration * 10) / 10;
          const blocking = Math.round(Math.max(0, duration - 50) * 10) / 10;

          snapshot.longTaskCount += 1;
          snapshot.longTaskTotalBlockingMs =
            Math.round((snapshot.longTaskTotalBlockingMs + blocking) * 10) / 10;

          if (snapshot.longTaskWorstMs === null || duration > snapshot.longTaskWorstMs) {
            snapshot.longTaskWorstMs = duration;
          }

          snapshot.updatedAt = Date.now();
        }
      });

      observeType(
        "long-animation-frame",
        { type: "long-animation-frame", buffered: true },
        (entries) => {
          for (const entry of entries) {
            if (!isLongAnimationFrameEntry(entry)) continue;

            const duration = Math.round(entry.duration * 10) / 10;

            const blocking =
              Math.round((entry.blockingDuration ?? Math.max(0, duration - 50)) * 10) / 10;

            snapshot.loafCount += 1;
            snapshot.loafTotalBlockingMs =
              Math.round((snapshot.loafTotalBlockingMs + blocking) * 10) / 10;

            if (snapshot.loafWorstMs === null || duration > snapshot.loafWorstMs) {
              snapshot.loafWorstMs = duration;
            }

            snapshot.updatedAt = Date.now();

            if (duration >= 120) {
              debugLog.warn(
                "Perf",
                `Long Animation Frame detected (${duration}ms, blocking ${blocking}ms).`,
              );
            }
          }
        },
      );

      snapshot.supportedTypes = [...activeTypes];
    };

    if (shouldAutoEnablePerfObservers()) {
      startObservers();
    }

    window.__dashboardPerf = {
      getReport: () => {
        startObservers();

        return { ...snapshot, supportedTypes: [...snapshot.supportedTypes] };
      },
      reset: () => {
        snapshot = createInitialSnapshot([...activeTypes]);
      },
    };

    return () => {
      for (const observer of observers) {
        try {
          observer.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }

      delete window.__dashboardPerf;
    };
  }, []);
}
