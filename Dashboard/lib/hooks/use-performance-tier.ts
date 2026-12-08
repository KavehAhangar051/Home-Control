"use client";

/**
 * @file lib/hooks/use-performance-tier.ts
 * @description Maps the explicit dashboard animation preference and the measured
 * requestAnimationFrame cadence to `html[data-perf-tier="full" | "lite"]`
 * and an SSR-safe `useSyncExternalStore` subscription for rich-but-adaptive UI rendering.
 */

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { FrameBudgetTracker } from "@/lib/frameBudget";
import {
  type PerformanceTier,
  resolveAdaptivePerformanceTier,
  resolveEffectivePerformanceTier,
} from "@/lib/performanceTier";

/** How often the measured cadence is re-evaluated against the tier thresholds. */
const TIER_EVALUATION_INTERVAL_MS = 2000;

let currentTier: PerformanceTier = "full";
const listeners = new Set<() => void>();

function setSharedPerformanceTier(next: PerformanceTier): void {
  if (typeof globalThis.document !== "undefined") {
    const root = globalThis.document.documentElement;

    if (root.dataset.perfTier !== next) {
      root.dataset.perfTier = next;
    }
  }

  if (next === currentTier) return;

  currentTier = next;

  for (const listener of listeners) {
    listener();
  }
}

function subscribePerformanceTier(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): PerformanceTier => currentTier;
const getServerSnapshot = (): PerformanceTier => "full";

function isDashboardHidden(): boolean {
  const dashboardState = document.documentElement.dataset.pageHidden;

  return dashboardState === undefined ? document.hidden : dashboardState === "true";
}

/**
 * Subscribes to the active performance tier (`"full" | "lite"`).
 * Only re-renders consumers when the effective tier actually changes.
 */
function usePerformanceTier(): PerformanceTier {
  return useSyncExternalStore(subscribePerformanceTier, getSnapshot, getServerSnapshot);
}

/**
 * Convenience boolean selector for components stepping down GPU blur/SMIL filters in `"lite"` tier.
 */
export function useIsLitePerformanceTier(): boolean {
  return usePerformanceTier() === "lite";
}

/**
 * Synchronizes the explicit animation preference to `html[data-perf-tier]` before paint,
 * then keeps sampling real frame deltas so a device that cannot hold its native cadence
 * is stepped down to the lite tier automatically.
 *
 * Sampling pauses whenever the dashboard is hidden, so a backgrounded tab never
 * contributes throttled frame deltas to the measurement.
 */
export function usePerformanceTierObserver(params: { animationsEnabled: boolean }): void {
  const { animationsEnabled } = params;

  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.animationsEnabled = animationsEnabled ? "true" : "false";
    }

    setSharedPerformanceTier(resolveEffectivePerformanceTier({ animationsEnabled }));
  }, [animationsEnabled]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (!animationsEnabled) return;

    const tracker = new FrameBudgetTracker();
    let frameId = 0;
    let lastTimestamp: number | null = null;
    let lastEvaluationAt = 0;
    let running = !isDashboardHidden();

    const sample = (timestamp: number) => {
      if (!running) return;

      if (lastTimestamp !== null) {
        tracker.addFrameDuration(timestamp - lastTimestamp);
      }

      lastTimestamp = timestamp;

      if (timestamp - lastEvaluationAt >= TIER_EVALUATION_INTERVAL_MS) {
        lastEvaluationAt = timestamp;
        const snapshot = tracker.getSnapshot();

        setSharedPerformanceTier(
          resolveAdaptivePerformanceTier({
            animationsEnabled: true,
            droppedFrameRatio: snapshot.sampleCount > 0 ? snapshot.droppedFrameRatio : null,
            sampleCount: snapshot.sampleCount,
            previousTier: currentTier,
          }),
        );
      }

      frameId = requestAnimationFrame(sample);
    };

    const setRunning = (nextRunning: boolean) => {
      if (nextRunning === running) return;

      running = nextRunning;

      if (!running) {
        cancelAnimationFrame(frameId);

        return;
      }

      // Drop the stale delta that spans the hidden period before resuming.
      lastTimestamp = null;
      frameId = requestAnimationFrame(sample);
    };

    const handleVisibility = () => setRunning(!isDashboardHidden());

    const handleDashboardVisibility = (event: Event) => {
      if (event instanceof CustomEvent && (event.detail === true || event.detail === false)) {
        setRunning(event.detail);
      } else {
        handleVisibility();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("dashboard:pagevisibilitychange", handleDashboardVisibility);

    if (running) frameId = requestAnimationFrame(sample);

    return () => {
      running = false;
      cancelAnimationFrame(frameId);
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("dashboard:pagevisibilitychange", handleDashboardVisibility);
    };
  }, [animationsEnabled]);
}
