// Adapted from https://beui.dev/components/motion/text-animation

import type { CSSProperties } from "react";

export type TextShimmerTone = "default" | "accent3" | "accent4" | "warning" | "secondary";

const TONE_VARS: Record<TextShimmerTone, { base: string; peak: string; fallback: string }> = {
  default: {
    base: "var(--text-muted)",
    peak: "var(--text-primary)",
    fallback: "text-text-secondary",
  },
  secondary: {
    base: "var(--text-muted)",
    peak: "var(--text-primary)",
    fallback: "text-text-secondary",
  },
  accent3: {
    base: "color-mix(in oklab, var(--accent3) 62%, var(--text-muted))",
    peak: "var(--accent3)",
    fallback: "text-accent3",
  },
  accent4: {
    base: "color-mix(in oklab, var(--accent4) 62%, var(--text-muted))",
    peak: "var(--accent4)",
    fallback: "text-accent4",
  },
  warning: {
    base: "color-mix(in oklab, var(--warning) 62%, var(--text-muted))",
    peak: "var(--warning)",
    fallback: "text-amber-700 dark:text-amber-300",
  },
};

export const TEXT_SHIMMER_CLASS_NAME =
  "beui-text-shimmer bg-[length:200%_100%] bg-clip-text text-transparent bg-[linear-gradient(110deg,var(--beui-shimmer-base)_30%,var(--beui-shimmer-peak)_50%,var(--beui-shimmer-base)_70%)]";

export function getTextShimmerFallbackClass(tone: TextShimmerTone = "default"): string {
  return TONE_VARS[tone].fallback;
}

export function textShimmerStyle(
  duration: number,
  tone: TextShimmerTone = "default",
): CSSProperties & {
  "--beui-shimmer-base": string;
  "--beui-shimmer-peak": string;
} {
  const palette = TONE_VARS[tone];

  return {
    "--beui-shimmer-base": palette.base,
    "--beui-shimmer-peak": palette.peak,
    animation: `beui-text-shimmer ${duration}s linear infinite`,
  };
}
