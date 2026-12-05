"use client";

import { useEffect } from "react";
import { debugLog } from "@/lib/debug";

export interface DashboardPerfSnapshot {
  /** Largest Contentful Paint (ms) if reported by the browser. */
  lcpMs: number | null;
  /** Maximum CLS session-window score observed in this document. */
  cls: number;
  /** Worst observed interaction-group latency; an in-session approximation, not field INP. */
  inpWorstMs: number | null;
  /** Event Timing breakdown for the interaction currently setting inpWorstMs. */
  inpWorstAttribution: DashboardInteractionAttribution | null;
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
  /** Timing and script attribution for the worst observed Long Animation Frame. */
  loafWorstAttribution: DashboardLoafAttribution | null;
  /** Total Long Animation Frame blocking duration (ms). */
  loafTotalBlockingMs: number;
  /** Supported PerformanceObserver entry types active in this session. */
  supportedTypes: string[];
  /** Timestamp (ms since epoch) of the most recent metric update. */
  updatedAt: number;
}

export interface DashboardInteractionAttribution {
  durationMs: number;
  inputDelayMs: number;
  processingDurationMs: number;
  presentationDelayMs: number;
}

export interface DashboardLoafScriptAttribution {
  durationMs: number;
  forcedStyleAndLayoutMs: number;
  invoker: string | null;
  invokerType: string | null;
  sourceURL: string | null;
  sourceFunctionName: string | null;
  windowAttribution: string | null;
}

export interface DashboardLoafAttribution {
  durationMs: number;
  blockingDurationMs: number;
  workDurationMs: number;
  renderDurationMs: number;
  preLayoutDurationMs: number;
  styleAndLayoutDurationMs: number;
  firstUIEventTimestampMs: number | null;
  scripts: DashboardLoafScriptAttribution[];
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

interface LongAnimationFrameScriptEntry {
  duration: number;
  forcedStyleAndLayoutDuration?: number;
  invoker?: string;
  invokerType?: string;
  sourceURL?: string;
  sourceFunctionName?: string;
  windowAttribution?: string;
}

interface LongAnimationFrameEntry extends PerformanceEntry {
  blockingDuration?: number;
  firstUIEventTimestamp?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: readonly LongAnimationFrameScriptEntry[];
}

interface EventPerformanceObserverInit extends PerformanceObserverInit {
  durationThreshold: number;
}

interface EventTimingEntry extends PerformanceEntry {
  interactionId?: number;
  processingStart?: number;
  processingEnd?: number;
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
    inpWorstAttribution: null,
    interactionCount: 0,
    loafCount: 0,
    longTaskCount: 0,
    longTaskWorstMs: null,
    longTaskTotalBlockingMs: 0,
    loafWorstMs: null,
    loafWorstAttribution: null,
    loafTotalBlockingMs: 0,
    supportedTypes,
    updatedAt: Date.now(),
  };
}

function roundDuration(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

function getScriptPath(sourceURL?: string): string | null {
  if (!sourceURL) return null;

  // Keep the useful asset path while excluding query/hash data from diagnostics.
  return sourceURL.split(/[?#]/, 1)[0].slice(0, 240) || null;
}

function getLoafAttribution(entry: LongAnimationFrameEntry): DashboardLoafAttribution {
  const endTime = entry.startTime + entry.duration;
  const renderStartMs = Number.isFinite(entry.renderStart) ? (entry.renderStart ?? 0) : null;

  const styleAndLayoutStartMs = Number.isFinite(entry.styleAndLayoutStart)
    ? (entry.styleAndLayoutStart ?? 0)
    : null;

  const firstUIEventTimestamp = Number.isFinite(entry.firstUIEventTimestamp)
    ? (entry.firstUIEventTimestamp ?? 0)
    : 0;

  const workDuration =
    renderStartMs === null ? entry.duration : renderStartMs - entry.startTime;

  const renderDuration = renderStartMs === null ? 0 : endTime - renderStartMs;

  const preLayoutDuration =
    renderStartMs === null || styleAndLayoutStartMs === null
      ? 0
      : styleAndLayoutStartMs - renderStartMs;

  const styleAndLayoutDuration =
    styleAndLayoutStartMs === null ? 0 : endTime - styleAndLayoutStartMs;

  const scripts = Array.isArray(entry.scripts)
    ? [...entry.scripts]
        .filter((script) => Number.isFinite(script.duration))
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 3)
        .map((script) => ({
          durationMs: roundDuration(script.duration),
          forcedStyleAndLayoutMs: roundDuration(script.forcedStyleAndLayoutDuration ?? 0),
          invoker: script.invoker ?? null,
          invokerType: script.invokerType ?? null,
          sourceURL: getScriptPath(script.sourceURL),
          sourceFunctionName: script.sourceFunctionName || null,
          windowAttribution: script.windowAttribution ?? null,
        }))
    : [];

  return {
    durationMs: roundDuration(entry.duration),
    blockingDurationMs: roundDuration(
      entry.blockingDuration ?? Math.max(0, entry.duration - 50),
    ),
    workDurationMs: roundDuration(workDuration),
    renderDurationMs: roundDuration(renderDuration),
    preLayoutDurationMs: roundDuration(preLayoutDuration),
    styleAndLayoutDurationMs: roundDuration(styleAndLayoutDuration),
    firstUIEventTimestampMs:
      firstUIEventTimestamp > 0 ? roundDuration(firstUIEventTimestamp) : null,
    scripts,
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
    const interactionDurations = new Map<number, number>();
    let clsSessionStart: number | null = null;
    let clsLastShiftTime: number | null = null;
    let clsSessionValue = 0;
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
            const shiftTime = entry.startTime;

            const startsNewSession =
              clsSessionStart === null ||
              clsLastShiftTime === null ||
              shiftTime - clsLastShiftTime >= 1000 ||
              shiftTime - clsSessionStart >= 5000;

            if (startsNewSession) {
              clsSessionStart = shiftTime;
              clsSessionValue = 0;
            }

            clsSessionValue += entry.value;
            clsLastShiftTime = shiftTime;
            snapshot.cls = Math.max(snapshot.cls, Math.round(clsSessionValue * 10000) / 10000);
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

          const previousInteractionDuration = interactionDurations.get(entry.interactionId);

          if (previousInteractionDuration === undefined || duration > previousInteractionDuration) {
            interactionDurations.set(entry.interactionId, duration);

            const processingStart = entry.processingStart ?? entry.startTime;
            const processingEnd = entry.processingEnd ?? processingStart;

            const inputDelayMs =
              Math.round(Math.max(0, processingStart - entry.startTime) * 10) / 10;

            const processingDurationMs =
              Math.round(Math.max(0, processingEnd - processingStart) * 10) / 10;

            const presentationDelayMs =
              Math.round(Math.max(0, duration - inputDelayMs - processingDurationMs) * 10) / 10;

            if (snapshot.inpWorstMs === null || duration > snapshot.inpWorstMs) {
              snapshot.inpWorstMs = duration;
              snapshot.inpWorstAttribution = {
                durationMs: duration,
                inputDelayMs,
                processingDurationMs,
                presentationDelayMs,
              };
            }
          }

          // Event Timing can emit multiple entries for one interaction. Keep the
          // short-lived grouping cache bounded on long-running dashboard sessions.
          if (interactionDurations.size > 200) {
            const oldestInteractionId = interactionDurations.keys().next().value;

            if (oldestInteractionId !== undefined) interactionDurations.delete(oldestInteractionId);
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
              snapshot.loafWorstAttribution = getLoafAttribution(entry);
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
        clsSessionStart = null;
        clsLastShiftTime = null;
        clsSessionValue = 0;
        interactionDurations.clear();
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
