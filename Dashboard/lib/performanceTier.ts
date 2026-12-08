/**
 * Resolves the visual performance tier from the dashboard's explicit animation preference
 * and from the measured frame-budget cadence delivered by `FrameBudgetTracker`.
 *
 * - The explicit "animations off" preference always forces `"lite"`. Users who turned
 *   effects off never see them re-enabled by a smooth frame window.
 * - When animations are enabled, the tier is driven by dropped-frame ratio with an
 *   asymmetric threshold (fast demote, slow promote) so it never oscillates on a
 *   single bad frame.
 */
export type PerformanceTier = "full" | "lite";

export interface AdaptiveTierInput {
  animationsEnabled: boolean;
  /** Dropped frames divided by sample count. `null` when no samples have been recorded. */
  droppedFrameRatio: number | null;
  /** How many frame samples the ratio was computed from. Below the warm-up size the ratio is ignored. */
  sampleCount: number;
  /** The previously applied tier, used for hysteresis. */
  previousTier: PerformanceTier;
}

/** Minimum samples before the measured ratio is allowed to change the tier. */
export const PERFORMANCE_TIER_WARMUP_SAMPLES = 60;

/** Ratio above which a `"full"` session is demoted to `"lite"`. */
export const PERFORMANCE_TIER_DEMOTE_RATIO = 0.08;

/** Ratio below which a `"lite"` session is allowed back to `"full"`. */
export const PERFORMANCE_TIER_PROMOTE_RATIO = 0.02;

/**
 * Pure selector used by both the runtime observer and unit tests. Isolates the
 * hysteresis rules from `useSyncExternalStore` wiring so they can be asserted
 * without any DOM.
 */
export function resolveAdaptivePerformanceTier(input: AdaptiveTierInput): PerformanceTier {
  if (!input.animationsEnabled) return "lite";

  if (input.droppedFrameRatio === null || input.sampleCount < PERFORMANCE_TIER_WARMUP_SAMPLES) {
    return input.previousTier;
  }

  if (input.previousTier === "full") {
    return input.droppedFrameRatio >= PERFORMANCE_TIER_DEMOTE_RATIO ? "lite" : "full";
  }

  return input.droppedFrameRatio <= PERFORMANCE_TIER_PROMOTE_RATIO ? "full" : "lite";
}

/**
 * Preference-only selector retained for callers that do not yet have cadence data
 * (initial paint, SSR, tests) and for the boot script that writes `data-perf-tier`
 * before React hydrates.
 */
export function resolveEffectivePerformanceTier(params: {
  animationsEnabled: boolean;
}): PerformanceTier {
  return params.animationsEnabled ? "full" : "lite";
}
