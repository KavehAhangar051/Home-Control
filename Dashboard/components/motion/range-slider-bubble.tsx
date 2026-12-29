"use client";
// beui.dev/components/motion/range-slider
// Edge-aware clamping adapted from https://microinteractions.dev/edge-aware-tooltip/

import {
  AnimatePresence,
  m,
  useMotionValue,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { SPRING_GLIDE, SPRING_PANEL, SPRING_PRESS, TRANSITION_EXIT_QUICK } from "@/lib/ease";
import { type SliderOptions, useSlider } from "@/lib/hooks/use-slider";
import { TOUCH_GESTURE_CLASS } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";

// Loose enough that the bubble keeps leaning a beat after the pointer stops.
const SPRING_TILT = { stiffness: 260, damping: 22, mass: 0.4 } as const;

/** Drag speed (px/s of track percent) that maxes out lean and squash. */
const FULL_TILT = 320;

export interface BubbleSliderProps extends SliderOptions {
  /** Formats the value shown in the bubble. */
  format?: (value: number) => string;
  className?: string;
}

/**
 * Slider with a value bubble that pops out of the thumb on grab, clamps inside
 * the track edges (edge-aware tooltip) while its pointer arrow stays pinned to
 * the thumb, and leans with drag velocity — composited via GPU transforms.
 */
export function BubbleSlider({ format, className, ...options }: BubbleSliderProps) {
  const reduce = useDashboardReducedMotion();

  // A bare number needs no valueText — it would only repeat aria-valuenow.
  const resolvedFormatValueText = options.formatValueText ?? format;
  const { percent, current, dragging, trackProps, sliderProps } = useSlider({
    ...options,
    ...(resolvedFormatValueText !== undefined ? { formatValueText: resolvedFormatValueText } : {}),
  });

  const trackWidth = useMotionValue(0);
  const bubbleWidth = useMotionValue(0);
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const track = trackProps.ref.current;

    if (!track) return;

    const measure = () => {
      // clientWidth stays in local CSS coordinates even inside a CSS-scaled Canvas sheet
      const width = track.clientWidth;

      if (width > 0 && trackWidth.get() !== width) trackWidth.set(width);
    };

    measure();
    const observer = new ResizeObserver(measure);

    observer.observe(track);

    return () => observer.disconnect();
  }, [trackProps.ref, trackWidth]);

  // The value is already snapped to the step — rounding here would only make
  // the bubble disagree with aria-valuenow on a fractional scale.
  const readout = format ? format(current) : current;

  useLayoutEffect(() => {
    if (!dragging) return;
    const bubble = bubbleRef.current;

    if (!bubble) return;

    const measureBubble = () => {
      const width = bubble.offsetWidth;

      if (width > 0 && bubbleWidth.get() !== width) bubbleWidth.set(width);
    };

    measureBubble();
    const observer = new ResizeObserver(measureBubble);
    observer.observe(bubble);

    return () => observer.disconnect();
  }, [dragging, bubbleWidth]);

  const target = useMotionValue(percent);

  useEffect(() => {
    target.set(percent);
  }, [percent, target]);

  const smooth = useSpring(target, SPRING_GLIDE);
  const pos = reduce ? target : smooth;
  const fillScaleX = useTransform(pos, [0, 100], [0, 1]);
  const thumbX = useTransform(() => (pos.get() / 100) * trackWidth.get());

  // Clamp the floating bubble center strictly inside [halfBubble, trackWidth - halfBubble]
  // while keeping the pointer arrow anchored 1:1 over the thumb.
  const bubbleX = useTransform(() => {
    const tx = thumbX.get();
    const tw = trackWidth.get();
    const bw = bubbleWidth.get();

    if (tw <= 0 || bw <= 0) return tx;

    if (bw >= tw) return tw / 2;
    const half = bw / 2;

    return Math.min(Math.max(tx, half), tw - half);
  });

  const arrowOffsetX = useTransform(() => {
    const bw = bubbleWidth.get();

    if (bw <= 0) return 0;
    const maxOffset = Math.max(0, bw / 2 - 10);

    return Math.min(Math.max(thumbX.get() - bubbleX.get(), -maxOffset), maxOffset);
  });

  // One spring drives the whole reaction: lean is signed, squash reads its
  // magnitude. Two springs off the same velocity would just run twice.
  const velocity = useVelocity(pos);

  const lean = useSpring(
    useTransform(velocity, [-FULL_TILT, 0, FULL_TILT], [1, 0, -1], { clamp: true }),
    SPRING_TILT,
  );

  const tilt = useTransform(lean, [-1, 1], [-16, 16]);
  const squash = useTransform(lean, [-1, 0, 1], [1.18, 1, 1.18]);
  const stretch = useTransform(lean, [-1, 0, 1], [0.88, 1, 0.88]);

  return (
    <div
      dir="ltr"
      className={cn(
        // px/pb leave room for the thumb, the bubble and the 48px hit area to
        // overhang the 8px track without escaping the component's own box
        "relative flex h-20 w-full items-end px-5 pb-5",
        options.disabled ? "pointer-events-none opacity-50" : undefined,
        className,
      )}
    >
      <div
        {...trackProps}
        className={cn(
          "relative h-2 w-full touch-pan-y rounded-full bg-secondary",
          TOUCH_GESTURE_CLASS,
          options.disabled ? undefined : "cursor-grab active:cursor-grabbing",
        )}
      >
        <m.div
          className="pointer-events-none absolute inset-0 origin-left rounded-full bg-accent3"
          style={{
            scaleX: fillScaleX,
            willChange: dragging ? "transform" : undefined,
            backfaceVisibility: "hidden",
          }}
        />

        {/* thumb — translates horizontally via GPU x without CSS left/width reflow */}
        <m.div
          className="pointer-events-none absolute left-0 top-1/2"
          style={{
            x: thumbX,
            willChange: dragging ? "transform" : undefined,
            backfaceVisibility: "hidden",
          }}
        >
          <m.div
            className="size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent3 bg-card-bg-solid shadow-sm [backface-visibility:hidden]"
            {...(!reduce ? { animate: { scale: dragging ? 1.25 : 1 } } : {})}
            transition={SPRING_PRESS}
          />
        </m.div>

        {/* edge-aware bubble — clamped inside track width while arrow tracks thumbX 1:1 */}
        <m.div
          className="pointer-events-none absolute bottom-6 left-0 z-20"
          style={{
            x: bubbleX,
            willChange: dragging ? "transform" : undefined,
            backfaceVisibility: "hidden",
          }}
        >
          <div className="-translate-x-1/2">
            <AnimatePresence>
              {dragging ? (
                <m.div
                  key="slider-bubble"
                  ref={bubbleRef}
                  initial={reduce ? false : { opacity: 0, scale: 0.92, y: 10 }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                  exit={
                    reduce
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, scale: 0.92, y: 10, transition: TRANSITION_EXIT_QUICK }
                  }
                  transition={reduce ? { duration: 0 } : SPRING_PANEL}
                  {...(!reduce
                    ? {
                        style: {
                          rotate: tilt,
                          scaleX: squash,
                          scaleY: stretch,
                          originY: 1,
                          willChange: "transform" as const,
                          backfaceVisibility: "hidden" as const,
                        },
                      }
                    : {})}
                  className="relative whitespace-nowrap rounded-xl bg-accent3 px-2.5 py-1 text-sm font-medium tabular-nums text-accent3-foreground shadow-md"
                >
                  {readout}
                  <m.span
                    style={{ x: arrowOffsetX }}
                    className="absolute -bottom-1 left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[3px] bg-accent3"
                  />
                </m.div>
              ) : null}
            </AnimatePresence>
          </div>
        </m.div>

        {/* 8px of track is not a touch target — pad the hit area out to 48px */}
        <button
          type="button"
          {...sliderProps}
          className="absolute -inset-y-5 -inset-x-3 cursor-[inherit] touch-pan-y rounded-full outline-none ring-accent3/30 focus-visible:ring-4"
        />
      </div>
    </div>
  );
}
