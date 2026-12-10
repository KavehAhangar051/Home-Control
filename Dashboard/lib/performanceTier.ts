/**
 * Visual fidelity tier for the dashboard.
 *
 * Product rule: **quality is never traded for frame rate while the user has
 * animations enabled**. Turning animations on means "show me the full dashboard";
 * the tier therefore depends only on that explicit preference and on nothing the
 * browser measures. `"lite"` exists for users who asked for reduced motion, not as
 * an automatic downgrade.
 *
 * The measured-cadence machinery below is retained as diagnostics: the frame-budget
 * tracker still records dropped frames, it just cannot change what is rendered. An
 * adaptive selector that can silently degrade the UI is exactly the regression this
 * module is written to prevent.
 */
export type PerformanceTier = "full" | "lite";

export interface AdaptiveTierInput {
  animationsEnabled: boolean;
  /** Dropped frames divided by sample count. Recorded for diagnostics only. */
  droppedFrameRatio: number | null;
  /** How many frame samples the ratio was computed from. Recorded for diagnostics only. */
  sampleCount: number;
  /** The previously applied tier. Retained for signature compatibility. */
  previousTier: PerformanceTier;
}

/**
 * Pure selector used by the runtime observer and by unit tests.
 *
 * Deliberately ignores `droppedFrameRatio`, `sampleCount` and `previousTier`: a slow
 * device keeps the full visual design and loses frames instead of losing quality.
 */
export function resolveAdaptivePerformanceTier(input: AdaptiveTierInput): PerformanceTier {
  return input.animationsEnabled ? "full" : "lite";
}

/**
 * Preference-only selector, used for the initial paint and by the boot script that
 * writes `data-perf-tier` before React hydrates.
 */
export function resolveEffectivePerformanceTier(params: {
  animationsEnabled: boolean;
}): PerformanceTier {
  return params.animationsEnabled ? "full" : "lite";
}

/**
 * Reports whether a tier downgrade is permitted. Every remaining `lite` rule in the
 * dashboard (backdrop blur, particle density, filter fills) must be reachable only
 * through an explicit user preference, so this guard documents and enforces that.
 */
export function canDegradeVisualFidelity(params: { animationsEnabled: boolean }): boolean {
  return !params.animationsEnabled;
}
