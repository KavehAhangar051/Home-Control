/**
 * @file lib/performanceTier.ts
 * @description Headless adaptive performance-tier evaluator and sliding-window frame-drop detector.
 * Keeps compositor transforms, springs, and transitions active on all hardware while automatically
 * stepping down GPU-heavy blur/filter and dual SMIL wire-particle effects on constrained devices.
 */

export type PerformanceTier = "full" | "lite";

export interface HardwareHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData?: boolean;
  prefersReducedData?: boolean;
}

export interface FrameDropMonitorOptions {
  /** Frame delta in ms above which a frame counts as dropped for a 60 Hz budget (default: 28 ms). */
  slowFrameMs?: number;
  /** Ignore single pauses larger than this (tab switch, modal pause, debugger breakpoint; default: 250 ms). */
  outlierPauseMs?: number;
  /** Sliding window size in frames (default: 16). */
  windowSize?: number;
  /** Number of slow frames within `windowSize` required to downgrade to `lite` (default: 6). */
  downgradeSlowCount?: number;
  /** Consecutive fast frames (`<= recoveryFrameMs`) required before promoting back to `full` (default: 90). */
  recoveryStreakFrames?: number;
  /** Frame delta threshold considered smooth for recovery (default: 20 ms). */
  recoveryFrameMs?: number;
}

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

