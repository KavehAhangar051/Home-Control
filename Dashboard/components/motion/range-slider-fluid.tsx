"use client";
// beui.dev/components/motion/range-slider

import { m, useMotionValue, useSpring, useTransform } from "motion/react";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";
import { useEffect } from "react";
import { SPRING_GLIDE, SPRING_PRESS } from "@/lib/ease";
import { type SliderOptions, useSlider } from "@/lib/hooks/use-slider";
import { TOUCH_GESTURE_CLASS } from "@/lib/touch";
import { cn } from "@/lib/utils";

export interface FluidSliderProps extends SliderOptions {
  /** Text shown on the left of the track. */
  label?: string;
  /** Formats the value shown on the right. */
  format?: (value: number) => string;
  /** Uses tighter padding & font sizing for compact/ultra IoT cards. */
  compact?: boolean;
  className?: string;
}

/**
 * Thumbless slider: the whole pill is the control. The fill glides to the new
 * value behind a rounded liquid cap, and the label reads inverted wherever the
 * fill has covered it — composited purely via percentage GPU transforms so it
 * stays exact at any container width or Canvas zoom level with zero layout reads.
 */
export function FluidSlider({
  label,
  // The value arrives already snapped to the step. Rounding it again would
  // only make the label and the announcement disagree with aria-valuenow.
  format = (v) => `${v}%`,
  compact = false,
  className,
  ...options
}: FluidSliderProps) {
  const reduce = useDashboardReducedMotion();

  const { percent, current, dragging, trackProps, sliderProps } = useSlider({
    ...options,
    formatValueText: options.formatValueText ?? format,
  });

  const target = useMotionValue(percent);

  useEffect(() => {
    target.set(percent);
  }, [percent, target]);

  const smooth = useSpring(target, SPRING_GLIDE);
  const pos = reduce ? target : smooth;

  // Percentage transforms are relative to each layer's own padding-box width,
  // making fill and counter-translated inverted label exact at any CSS scale/zoom
  // without ResizeObserver or getBoundingClientRect() double-scaling bugs.
  const fillX = useTransform(pos, [0, 100], ["-100%", "0%"]);
  const labelCounterX = useTransform(pos, [0, 100], ["100%", "0%"]);

  const labelRowClass = compact
    ? "px-3 text-xs font-medium"
    : "px-4 sm:px-5 text-xs sm:text-sm font-medium";

  const row = (
    <>
      {label ? (
        <span dir="auto" className="truncate">
          {label}
        </span>
      ) : (
        <span />
      )}
      <span className="shrink-0 tabular-nums">{format(current)}</span>
    </>
  );

  return (
    <m.div
      {...trackProps}
      dir="ltr"
      // Scale only on Y during drag so horizontal pointer hit edges never shift.
      {...(!reduce ? { animate: { scaleY: dragging ? 1.04 : 1 } } : {})}
      transition={SPRING_PRESS}
      style={{ willChange: dragging ? "transform" : undefined }}
      className={cn(
        "relative flex h-12 w-full touch-pan-y overflow-hidden rounded-full bg-secondary border border-border-color/60",
        TOUCH_GESTURE_CLASS,
        options.disabled ? "pointer-events-none opacity-50" : "cursor-grab active:cursor-grabbing",
        className,
      )}
    >
      {/* uncovered label — sits on the muted track */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 flex items-center justify-between gap-2 text-text-primary",
          labelRowClass,
        )}
      >
        {row}
      </div>

      {/* Sliding rounded pill fill + counter-translated inverted label */}
      <m.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-full bg-accent3"
        style={{
          x: fillX,
          willChange: dragging ? "transform" : undefined,
          backfaceVisibility: "hidden",
        }}
      >
        <m.div
          className={cn(
            "pointer-events-none absolute inset-0 flex items-center justify-between gap-2 text-accent3-foreground",
            labelRowClass,
          )}
          style={{
            x: labelCounterX,
            willChange: dragging ? "transform" : undefined,
            backfaceVisibility: "hidden",
          }}
        >
          {row}
        </m.div>
      </m.div>

      {/* focusable, keyboard-controlled handle surface. The ring is inset — an
          outset one is clipped away by the track's overflow-hidden. */}
      <button
        type="button"
        {...sliderProps}
        className="absolute inset-0 touch-pan-y rounded-full outline-none ring-inset ring-accent3/40 focus-visible:ring-4"
      />
    </m.div>
  );
}
