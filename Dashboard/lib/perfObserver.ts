"use client";

import { useEffect } from "react";
import { debugLog } from "@/lib/debug";
import { type FrameBudgetSnapshot, FrameBudgetTracker } from "@/lib/frameBudget";
import { isJsonBoolean, isJsonNumber } from "@/lib/json";
import { readKvSync } from "@/lib/localDb/indexedKv";
import {
  endPerfumeMark,
  getPerfumeSnapshot,
  type PerfumeSnapshot,
  resetPerfumeSnapshot,
  runPerfumeSelfProbe,
  startPerfumeMark,
  startPerfumeMonitor,
} from "@/lib/perfumeMonitor";
import type { R3fProbeSnapshot } from "@/lib/r3fDiagnostics";
import {
  getWebVitalsSnapshot,
  resetWebVitalsSnapshot,
  startWebVitalsMonitor,
  type WebVitalsSnapshot,
} from "@/lib/webVitalsMonitor";

const DIAGNOSTICS_STORAGE_KEY = "dashboard_perf_diagnostics";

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
  /** Rolling requestAnimationFrame cadence and missed-frame data. */
  frameBudget: FrameBudgetSnapshot;
  /** Official Core Web Vitals and attribution snapshot from `web-vitals/attribution`. */
  webVitals: WebVitalsSnapshot;
  /** Real User Monitoring snapshot collected by `perfume.js`. */
  perfume: PerfumeSnapshot;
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
  startMark: (name: string) => void;
  endMark: (name: string) => void;
  runPerfumeProbe: () => Promise<void>;
  probeR3f: () => Promise<R3fProbeSnapshot>;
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
    isJsonNumber(entry.value) &&
    "hadRecentInput" in entry &&
    isJsonBoolean(entry.hadRecentInput)
  );
}

function isEventTimingEntry(entry: PerformanceEntry): entry is EventTimingEntry {
  return (
    entry.entryType === "event" && "interactionId" in entry && isJsonNumber(entry.interactionId)
  );
}

function isLongAnimationFrameEntry(entry: PerformanceEntry): entry is LongAnimationFrameEntry {
  return (
    entry.entryType === "long-animation-frame" &&
    (!("blockingDuration" in entry) || isJsonNumber(entry.blockingDuration))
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
    frameBudget: new FrameBudgetTracker().getSnapshot(),
    webVitals: getWebVitalsSnapshot(),
    perfume: getPerfumeSnapshot(),
    supportedTypes,
    updatedAt: Date.now(),
  };
}

function roundDuration(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

function getScriptPath(sourceURL?: string): string | null {
  if (!sourceURL) return null;

  const qIdx = sourceURL.indexOf("?");
  const hIdx = sourceURL.indexOf("#");

  let cut = sourceURL.length;

  if (qIdx >= 0 && qIdx < cut) cut = qIdx;

  if (hIdx >= 0 && hIdx < cut) cut = hIdx;

  if (cut > 240) cut = 240;

  return cut > 0 ? sourceURL.slice(0, cut) : null;
}

function mapLoafScript(script: LongAnimationFrameScriptEntry): DashboardLoafScriptAttribution {
  return {
    durationMs: roundDuration(script.duration),
    forcedStyleAndLayoutMs: roundDuration(script.forcedStyleAndLayoutDuration ?? 0),
    invoker: script.invoker ?? null,
    invokerType: script.invokerType ?? null,
    sourceURL: getScriptPath(script.sourceURL),
    sourceFunctionName: script.sourceFunctionName || null,
    windowAttribution: script.windowAttribution ?? null,
  };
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

  const workDuration = renderStartMs === null ? entry.duration : renderStartMs - entry.startTime;
  const renderDuration = renderStartMs === null ? 0 : endTime - renderStartMs;

  const preLayoutDuration =
    renderStartMs === null || styleAndLayoutStartMs === null
      ? 0
      : styleAndLayoutStartMs - renderStartMs;

  const styleAndLayoutDuration =
    styleAndLayoutStartMs === null ? 0 : endTime - styleAndLayoutStartMs;

  // Single-pass top-3 selection avoids array copy + full sort on every Long Animation Frame
  const scripts: DashboardLoafScriptAttribution[] = [];

  if (Array.isArray(entry.scripts) && entry.scripts.length > 0) {
    let top0: LongAnimationFrameScriptEntry | null = null;
    let top1: LongAnimationFrameScriptEntry | null = null;
    let top2: LongAnimationFrameScriptEntry | null = null;

    for (let i = 0; i < entry.scripts.length; i++) {
      const candidate = entry.scripts[i];

      if (!Number.isFinite(candidate.duration)) continue;

      if (top0 === null || candidate.duration > top0.duration) {
        top2 = top1;
        top1 = top0;
        top0 = candidate;
      } else if (top1 === null || candidate.duration > top1.duration) {
        top2 = top1;
        top1 = candidate;
      } else if (top2 === null || candidate.duration > top2.duration) {
        top2 = candidate;
      }
    }

    if (top0 !== null) scripts.push(mapLoafScript(top0));

    if (top1 !== null) scripts.push(mapLoafScript(top1));

    if (top2 !== null) scripts.push(mapLoafScript(top2));
  }

  return {
    durationMs: roundDuration(entry.duration),
    blockingDurationMs: roundDuration(entry.blockingDuration ?? Math.max(0, entry.duration - 50)),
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

    if (readKvSync(DIAGNOSTICS_STORAGE_KEY) === "1") return true;
  } catch {
    // Ignore storage access failures in restricted environments.
  }

  return false;
}

/**
 * Headless runtime telemetry for web vitals, long frames and display-relative frame cadence.
 * Production starts lazily unless diagnostics mode is enabled, so normal sessions pay no monitor cost.
 */
export function usePerfObserver(): void {
  useEffect(() => {
    if (typeof window === "undefined" || typeof PerformanceObserver === "undefined") return;

    const supportedSet = new Set<string>(
      Array.isArray(PerformanceObserver.supportedEntryTypes)
        ? PerformanceObserver.supportedEntryTypes
        : [],
    );

    const activeTypes: string[] = [];
    const observers: PerformanceObserver[] = [];
    const interactionDurations = new Map<number, number>();
    const frameBudget = new FrameBudgetTracker();
    let clsSessionStart: number | null = null;
    let clsLastShiftTime: number | null = null;
    let clsSessionValue = 0;
    let snapshot = createInitialSnapshot(activeTypes);
    let started = false;
    let frameId = 0;
    let lastFrameTimestamp = 0;

    const sampleFrameBudget = (timestamp: number) => {
      frameId = 0;

      if (document.visibilityState === "hidden") {
        lastFrameTimestamp = 0;

        return;
      }

      if (lastFrameTimestamp > 0) frameBudget.addFrameDuration(timestamp - lastFrameTimestamp);
      lastFrameTimestamp = timestamp;
      frameId = requestAnimationFrame(sampleFrameBudget);
    };

    const startFrameSampling = () => {
      if (frameId !== 0 || document.visibilityState === "hidden") return;

      lastFrameTimestamp = 0;
      frameId = requestAnimationFrame(sampleFrameBudget);
    };

    const stopFrameSampling = () => {
      if (frameId !== 0) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }

      // Do not count the time spent in a background tab as a dropped frame.
      lastFrameTimestamp = 0;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stopFrameSampling();
      } else if (started) {
        startFrameSampling();
      }
    };

    const observeType = (
      type: string,
      options: PerformanceObserverInit,
      onEntries: (entries: readonly PerformanceEntry[]) => void,
    ) => {
      if (!supportedSet.has(type)) return;

      try {
        const observer = new PerformanceObserver((list) => onEntries(list.getEntries()));
        observer.observe(options);
        observers.push(observer);
        activeTypes.push(type);
      } catch {
        // Ignore unsupported observer option combinations in older engines.
      }
    };

    const startObservers = () => {
      if (started) return;
      started = true;
      startFrameSampling();
      startWebVitalsMonitor();
      startPerfumeMonitor();

      observeType(
        "largest-contentful-paint",
        { type: "largest-contentful-paint", buffered: true },
        (entries) => {
          const last = entries[entries.length - 1];

          if (!last) return;
          snapshot.lcpMs = roundDuration(last.startTime);
          snapshot.updatedAt = Date.now();
        },
      );

      observeType("layout-shift", { type: "layout-shift", buffered: true }, (entries) => {
        for (const entry of entries) {
          if (!isLayoutShiftEntry(entry) || entry.hadRecentInput) continue;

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
      });

      const eventObserverOptions: EventPerformanceObserverInit = {
        type: "event",
        buffered: true,
        durationThreshold: 16,
      };

      observeType("event", eventObserverOptions, (entries) => {
        for (const entry of entries) {
          if (!isEventTimingEntry(entry) || !entry.interactionId) continue;

          const duration = roundDuration(entry.duration);
          snapshot.interactionCount += 1;
          const previousDuration = interactionDurations.get(entry.interactionId);

          if (previousDuration === undefined || duration > previousDuration) {
            interactionDurations.set(entry.interactionId, duration);
            const processingStart = entry.processingStart ?? entry.startTime;
            const processingEnd = entry.processingEnd ?? processingStart;
            const inputDelayMs = roundDuration(processingStart - entry.startTime);
            const processingDurationMs = roundDuration(processingEnd - processingStart);

            const presentationDelayMs = roundDuration(
              duration - inputDelayMs - processingDurationMs,
            );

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

          if (interactionDurations.size > 200) {
            const oldestId = interactionDurations.keys().next().value;

            if (oldestId !== undefined) interactionDurations.delete(oldestId);
          }

          snapshot.updatedAt = Date.now();
        }
      });

      observeType("longtask", { type: "longtask", buffered: true }, (entries) => {
        for (const entry of entries) {
          const duration = roundDuration(entry.duration);
          const blocking = roundDuration(duration - 50);
          snapshot.longTaskCount += 1;
          snapshot.longTaskTotalBlockingMs = roundDuration(
            snapshot.longTaskTotalBlockingMs + blocking,
          );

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

            const duration = roundDuration(entry.duration);

            const blocking = roundDuration(entry.blockingDuration ?? Math.max(0, duration - 50));

            snapshot.loafCount += 1;
            snapshot.loafTotalBlockingMs = roundDuration(snapshot.loafTotalBlockingMs + blocking);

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

    document.addEventListener("visibilitychange", handleVisibilityChange);

    if (shouldAutoEnablePerfObservers()) startObservers();

    window.__dashboardPerf = {
      getReport: () => {
        startObservers();
        snapshot.frameBudget = frameBudget.getSnapshot();
        snapshot.webVitals = getWebVitalsSnapshot();
        snapshot.perfume = getPerfumeSnapshot();

        return {
          ...snapshot,
          frameBudget: { ...snapshot.frameBudget },
          webVitals: snapshot.webVitals,
          perfume: snapshot.perfume,
          supportedTypes: [...snapshot.supportedTypes],
        };
      },
      reset: () => {
        clsSessionStart = null;
        clsLastShiftTime = null;
        clsSessionValue = 0;
        interactionDurations.clear();
        frameBudget.reset();
        resetWebVitalsSnapshot();
        resetPerfumeSnapshot();
        lastFrameTimestamp = 0;
        snapshot = createInitialSnapshot([...activeTypes]);
      },
      startMark: (name: string) => {
        startObservers();
        startPerfumeMark(name);
      },
      endMark: (name: string) => {
        endPerfumeMark(name);
      },
      runPerfumeProbe: () => {
        startObservers();

        return runPerfumeSelfProbe();
      },
      probeR3f: async () => {
        const { probeR3fRenderer } = await import("@/lib/r3fDiagnostics");

        return probeR3fRenderer();
      },
    };

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopFrameSampling();

      for (const observer of observers) {
        try {
          observer.disconnect();
        } catch {
          // Ignore disconnect errors.
        }
      }

      delete window.__dashboardPerf;
    };
  }, []);
}
