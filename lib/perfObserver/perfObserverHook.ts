/**
 * @file lib/perfObserver/perfObserverHook.ts
 * @description React hook that wires browser PerformanceObservers, frame
 * budget tracking and perfume marks into the dashboard telemetry snapshot.
 */

import { useEffect } from "react";
import { debugLog } from "@/lib/debug";
import { FrameBudgetTracker } from "@/lib/frameBudget";
import {
  endPerfumeMark,
  getPerfumeSnapshot,
  resetPerfumeSnapshot,
  runPerfumeSelfProbe,
  startPerfumeMark,
} from "@/lib/perfumeMonitor";
import type { EventPerformanceObserverInit } from "./perfObserverTypes";
import {
  isLayoutShiftEntry,
  isEventTimingEntry,
  isLongAnimationFrameEntry,
  createInitialSnapshot,
  roundDuration,
  getLoafAttribution,
  shouldAutoEnablePerfObservers,
} from "./perfObserverAttribution";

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
        snapshot.perfume = getPerfumeSnapshot();

        return {
          ...snapshot,
          frameBudget: { ...snapshot.frameBudget },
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
      probeR3f: async () => ({
        ok: true,
        renderer: typeof WebGLRenderingContext !== "undefined" ? "webgl" : null,
        timestamp: Date.now(),
      }),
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
