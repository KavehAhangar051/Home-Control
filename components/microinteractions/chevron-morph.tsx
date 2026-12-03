"use client";
// Source: https://microinteractions.dev/chevron-morph/

import type * as React from "react";
import { cn } from "@/lib/utils";

const PATHS = {
  previous: { chevron: "M14 7L9 12L14 17", line: "M16 12H8" },
  next: { chevron: "M10 7L15 12L10 17", line: "M8 12H16" },
} as const;

/**
 * Host utility classes for any button or link containing a `<ChevronMorphIcon />`.
 */
export const CHEVRON_MORPH_HOST_CLASSES = "group/morph [--morph-ease:cubic-bezier(0.19,1,0.22,1)]";

export function ChevronMorphIcon({
  direction,
  className,
}: {
  direction: "previous" | "next";
  className?: string;
}) {
  const previous = direction === "previous";

  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn(
        "size-4.5 shrink-0 overflow-visible rtl:-scale-x-100 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]",
        className,
      )}
    >
      <path
        d={PATHS[direction].chevron}
        className={cn(
          "transition-transform duration-190 ease-(--morph-ease) group-focus-visible/morph:duration-0 motion-reduce:transition-none",
          previous
            ? "group-focus-visible/morph:transform-[translateX(-2px)] pointer-fine:group-hover/morph:transform-[translateX(-2px)]"
            : "group-focus-visible/morph:transform-[translateX(2px)] pointer-fine:group-hover/morph:transform-[translateX(2px)]",
        )}
      />
      <path
        d={PATHS[direction].line}
        className={cn(
          "transform-[scaleX(0.5)] opacity-0 transition-[opacity,transform] transform-fill duration-190 ease-(--morph-ease) group-focus-visible/morph:transform-[scaleX(1)] group-focus-visible/morph:opacity-100 group-focus-visible/morph:duration-0 pointer-fine:group-hover/morph:transform-[scaleX(1)] pointer-fine:group-hover/morph:opacity-100 motion-reduce:transition-none",
          previous ? "origin-right" : "origin-left",
        )}
      />
    </svg>
  );
}

