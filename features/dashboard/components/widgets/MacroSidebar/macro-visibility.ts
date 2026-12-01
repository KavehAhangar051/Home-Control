import type { Macro } from "@/features/iot/hooks/store/types";

const BIDI_CHARS_REGEX = /[\u200c\u200f\u202a-\u202e]/g;
const MULTI_SPACE_REGEX = /\s+/g;

export function filterVisibleMacros(macros: readonly Macro[]): Macro[] {
  return macros.filter(
    (macro) =>
      macro.title.replace(BIDI_CHARS_REGEX, "").replace(MULTI_SPACE_REGEX, " ").trim() !==
      "تمام سگمنت ها روشن",
  );
}
