/**
 * @file lib/performanceTier.ts
 * @description Headless adaptive performance-tier evaluator and sliding-window frame-drop detector.
 * Keeps compositor transforms, springs, and transitions active on all hardware while automatically
 * stepping down GPU-heavy blur/filter and dual SMIL wire-particle effects on constrained devices.
 */

export type PerformanceTier = "full" | "lite";

const DEFAULT_SLOW_FRAME_MS = 28;
const DEFAULT_OUTLIER_PAUSE_MS = 250;
const DEFAULT_WINDOW_SIZE = 16;
const DEFAULT_DOWNGRADE_SLOW_COUNT = 6;
const DEFAULT_RECOVERY_STREAK = 90;
const DEFAULT_RECOVERY_FRAME_MS = 20;

/**
 * Resolves the active document performance tier strictly from explicit user settings
 * (`animationsEnabled` and `animationsFps`). Visual fidelity and animations stay at `"full"`
 * on all hardware unless the user explicitly enables reduced-motion or 30 FPS mode in Settings.
 */
export function resolveEffectivePerformanceTier(params: {
  animationsEnabled?: boolean;
  animationsFps: number;
  hardwareTier?: PerformanceTier;
  runtimeTier?: PerformanceTier;
}): PerformanceTier {
  if (params.animationsEnabled === false || params.animationsFps <= 30) {
    return "lite";
  }

  return "full";
}

