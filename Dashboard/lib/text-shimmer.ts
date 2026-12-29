import type { CSSProperties } from "react";

export type TextShimmerTone = "default" | "accent" | "muted" | "success" | "warning" | "destructive";

export const TEXT_SHIMMER_CLASS_NAME =
  "animate-pulse bg-clip-text";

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
    case "destructive":
      return "text-destructive";
    default:
      return "text-text-primary";
  }
}

export function textShimmerStyle(duration = 2.2, _tone: TextShimmerTone = "default"): CSSProperties {
  return {
    animationDuration: `${Math.max(0.6, duration)}s`,
  };
}
