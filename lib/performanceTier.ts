/**
 * @file lib/performanceTier.ts
 * @description Headless adaptive performance-tier evaluator and sliding-window frame-drop detector.
 * Keeps compositor transforms, springs, and transitions active on all hardware while automatically
 * stepping down GPU-heavy blur/filter and dual SMIL wire-particle effects on constrained devices.
 */

export type PerformanceTier = "full" | "lite";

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

