/**
 * Resolves the visual performance tier from the dashboard's explicit animation preference.
 * Reduced effects are enabled only when the user turns animations off.
 */
export type PerformanceTier = "full" | "lite";

export function resolveEffectivePerformanceTier(params: {
  animationsEnabled: boolean;
}): PerformanceTier {
  return params.animationsEnabled ? "full" : "lite";
}
