import type { CSSProperties } from "react";

export type TextShimmerTone = "default" | "accent" | "muted" | "success" | "warning" | "danger";
export const TEXT_SHIMMER_CLASS_NAME = "hc-text-shimmer";

export function getTextShimmerFallbackClass(tone: TextShimmerTone = "default"): string {
  switch (tone) {
    case "accent":
      return "text-accent3";
    case "muted":
      return "text-text-muted";
    case "success":
      return "text-success";
    case "warning":
      return "text-warning";
    case "danger":
      return "text-destructive";
    default:
      return "text-text-primary";
  }
}

export function textShimmerStyle(_tone?: TextShimmerTone, durationSec = 2.4): CSSProperties {
  return {
    ["--shimmer-duration" as string]: `${durationSec}s`,
  };
}
