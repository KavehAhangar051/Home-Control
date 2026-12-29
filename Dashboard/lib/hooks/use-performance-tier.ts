"use client";

/**
 * @file lib/hooks/use-performance-tier.ts
 * @description Maps the explicit dashboard animation preference and the measured
 * requestAnimationFrame cadence to `html[data-perf-tier="full" | "lite"]`
 * and an SSR-safe `useSyncExternalStore` subscription for rich-but-adaptive UI rendering.
 */

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { DASHBOARD_EVENTS } from "@/lib/contracts/dashboardEvents";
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

    if (root.dataset["perfTier"] !== next) {
      root.dataset["perfTier"] = next;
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
  const dashboardState = document.documentElement.dataset["pageHidden"];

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

/** Initial calibration burst duration after mount or tab resume (covers >180 frames at 60Hz). */
const INITIAL_SAMPLE_BURST_MS = 3500;

/** Active sampling window triggered by user interaction before returning to 0-rAF idle. */
const INTERACTION_SAMPLE_BURST_MS = 4500;

/** Minimum gap between burst-extension refreshes during continuous gestures. */
const INTERACTION_EXTEND_THROTTLE_MS = 500;

/**
 * Synchronizes the explicit animation preference to `html[data-perf-tier]` before paint and,
 * while animations are enabled, samples real frame deltas in bounded startup and interaction
 * bursts for diagnostics.
 *
 * The measurements never change the rendered tier: an enabled animation preference always
 * keeps the full visual design, on every device. Only turning animations off selects `"lite"`.
 * Sampling pauses whenever the dashboard is hidden, so a backgrounded tab never contributes
 * throttled deltas.
 */
export function usePerformanceTierObserver(params: { animationsEnabled: boolean }): void {
  const { animationsEnabled } = params;

  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset["animationsEnabled"] = animationsEnabled ? "true" : "false";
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
    let burstEndsAt = 0;
    let lastInteractionAt = 0;
    let running = false;

    /**
     * Cadence is measured for diagnostics only. The tier stays `"full"` for as long
     * as animations are enabled: quality is never traded for frame rate.
     */
    const evaluateTier = () => {
      tracker.getSnapshot();

      setSharedPerformanceTier(
        resolveAdaptivePerformanceTier({
          animationsEnabled: true,
          droppedFrameRatio: null,
          sampleCount: 0,
          previousTier: currentTier,
        }),
      );
    };

    const stopBurst = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(frameId);
      frameId = 0;
      lastTimestamp = null;
    };

    const sample = (timestamp: number) => {
      if (!running) return;

      if (lastTimestamp !== null) {
        tracker.addFrameDuration(timestamp - lastTimestamp);
      }

      lastTimestamp = timestamp;

      if (timestamp - lastEvaluationAt >= TIER_EVALUATION_INTERVAL_MS) {
        lastEvaluationAt = timestamp;
        evaluateTier();
      }

      if (timestamp >= burstEndsAt) {
        evaluateTier();
        stopBurst();

        return;
      }

      frameId = requestAnimationFrame(sample);
    };

    const startOrExtendBurst = (durationMs: number) => {
      if (isDashboardHidden()) return;

      const now = performance.now();
      burstEndsAt = Math.max(burstEndsAt, now + durationMs);

      if (running) return;

      running = true;
      lastTimestamp = null;
      lastEvaluationAt = now;
      frameId = requestAnimationFrame(sample);
    };

    const handleInteraction = () => {
      const now = performance.now();

      if (now - lastInteractionAt < INTERACTION_EXTEND_THROTTLE_MS) return;
      lastInteractionAt = now;
      startOrExtendBurst(INTERACTION_SAMPLE_BURST_MS);
    };

    const handleVisibility = () => {
      if (isDashboardHidden()) {
        stopBurst();
      } else {
        startOrExtendBurst(INITIAL_SAMPLE_BURST_MS);
      }
    };

    const handleDashboardVisibility = (event: Event) => {
      if (event instanceof CustomEvent && (event.detail === true || event.detail === false)) {
        if (event.detail) {
          startOrExtendBurst(INITIAL_SAMPLE_BURST_MS);
        } else {
          stopBurst();
        }
      } else {
        handleVisibility();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, handleDashboardVisibility);
    window.addEventListener("pointerdown", handleInteraction, { passive: true });
    window.addEventListener("wheel", handleInteraction, { passive: true });
    window.addEventListener("touchstart", handleInteraction, { passive: true });
    window.addEventListener("keydown", handleInteraction, { passive: true });

    if (!isDashboardHidden()) {
      startOrExtendBurst(INITIAL_SAMPLE_BURST_MS);
    }

    return () => {
      stopBurst();
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener(
        DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
        handleDashboardVisibility,
      );
      window.removeEventListener("pointerdown", handleInteraction);
      window.removeEventListener("wheel", handleInteraction);
      window.removeEventListener("touchstart", handleInteraction);
      window.removeEventListener("keydown", handleInteraction);
    };
  }, [animationsEnabled]);
}
