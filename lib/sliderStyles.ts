export type SliderStylePreference = "auto" | "classic" | "fluid" | "elastic" | "wave" | "inline" | "bubble" | "ruler";
export type SliderVariant = "classic" | "fluid" | "elastic" | "wave" | "inline" | "bubble" | "ruler";

export function resolveEffectiveSliderVariant(
  pref?: SliderStylePreference | string,
  _reducedMotion?: boolean,
): SliderVariant {
  if (!pref || pref === "auto") return "classic";
  return pref as SliderVariant;
}
