"use client";
// Adapted from https://beui.dev/components/motion/text-animation

import type { ElementType, ReactNode } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import {
  getTextShimmerFallbackClass,
  TEXT_SHIMMER_CLASS_NAME,
  type TextShimmerTone,
  textShimmerStyle,
} from "@/lib/text-shimmer";
import { cn } from "@/lib/utils";

interface TextShimmerProps {
  children: ReactNode;
  /** Element to render the text as. Default: "span" */
  as?: ElementType;
  /** Length of one shimmer sweep (s). Default: 2.2 */
  duration?: number;
  /** Semantic color tone matched to dashboard tokens. */
  tone?: TextShimmerTone;
  /** Classes merged onto the text element. */
  className?: string;
}

export function TextShimmer({
  children,
  as: Comp = "span",
  duration = 2.2,
  tone = "default",
  className,
}: TextShimmerProps) {
  const reduceMotion = useDashboardReducedMotion();

  if (reduceMotion) {
    return (
      <Comp className={cn("inline-block", getTextShimmerFallbackClass(tone), className)}>
        {children}
      </Comp>
    );
  }

  return (
    <Comp
      style={textShimmerStyle(duration, tone)}
      className={cn("inline-block", TEXT_SHIMMER_CLASS_NAME, className)}
    >
      {children}
    </Comp>
  );
}
