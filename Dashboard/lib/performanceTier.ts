export type PerformanceTier = "full" | "lite";

export function resolveEffectivePerformanceTier(params: {
  animationsEnabled: boolean;
}): PerformanceTier {
  return params.animationsEnabled ? "full" : "lite";
}

export function resolveAdaptivePerformanceTier(params: {
  animationsEnabled: boolean;
  droppedFrameRatio: number | null;
  sampleCount: number;
  previousTier: PerformanceTier;
}): PerformanceTier {
  return params.animationsEnabled ? "full" : "lite";
}
