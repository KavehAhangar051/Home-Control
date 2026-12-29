"use client";

import type { HTMLMotionProps, Transition } from "motion/react";
import { m, useInView } from "motion/react";
import * as React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DURATION, EASE_OUT } from "@/lib/ease";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { isJsonNumber } from "@/lib/json";
import { cn } from "@/lib/utils";

type InViewMargin = NonNullable<Parameters<typeof useInView>[1]>["margin"];

export interface BlurProps extends HTMLMotionProps<"div"> {
  /** Starting optical blur radius in px. Default: `8`. */
  initialBlur?: number;
  /** Target blur radius in px. When `0`, clears `filter: none` on finish to free VRAM. Default: `0`. */
  blur?: number;
  /** Optional entrance delay in milliseconds. Default: `0`. */
  delay?: number;
  /** Trigger reveal when entering the viewport instead of immediately on mount. Default: `false`. */
  inView?: boolean;
  /** IntersectionObserver rootMargin when `inView` is enabled. Default: `"0px"`. */
  inViewMargin?: InViewMargin;
  /** Only trigger `inView` reveal once. Default: `true`. */
  inViewOnce?: boolean;
}

const DEFAULT_INITIAL_BLUR_PX = 8;
const MAX_BLUR_PX = 16;

const DEFAULT_BLUR_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OUT,
};

const DEFAULT_BLUR_EXIT = {
  opacity: 0,
  filter: "blur(6px)",
  transition: { duration: 0.18, ease: EASE_OUT },
} as const;

interface TransitionTiming {
  duration?: number | undefined;
  delay?: number | undefined;
}

function parseTransitionTiming(value: Transition | undefined): TransitionTiming {
  if (value == null) return {};

  const duration = Object.getOwnPropertyDescriptor(value, "duration")?.value;
  const delay = Object.getOwnPropertyDescriptor(value, "delay")?.value;

  return {
    duration: isJsonNumber(duration) ? duration : undefined,
    delay: isJsonNumber(delay) ? delay : undefined,
  };
}

const LITE_BLUR_INITIAL = { opacity: 0.01, y: 4 } as const;
const LITE_BLUR_ANIMATE = { opacity: 1, y: 0 } as const;

const LITE_BLUR_EXIT = {
  opacity: 0,
  transition: { duration: 0.14, ease: EASE_OUT },
} as const;

const REDUCED_BLUR_EXIT = { opacity: 0, transition: { duration: 0 } } as const;
const ZERO_DURATION_TRANSITION = { duration: 0 } as const;

function resolveBlurExit(transition: Transition | undefined, isLiteTier: boolean) {
  const { duration } = parseTransitionTiming(transition);

  if (duration !== undefined) {
    const scaled = Math.round(duration * DURATION.exitRatio * 1000) * 0.001;
    const clamped = scaled < 0.06 ? 0.06 : scaled > 0.18 ? 0.18 : scaled;

    if (isLiteTier) {
      return {
        opacity: 0,
        transition: { duration: clamped, ease: EASE_OUT },
      } as const;
    }

    return {
      opacity: 0,
      filter: "blur(6px)",
      transition: { duration: clamped, ease: EASE_OUT },
    } as const;
  }

  return isLiteTier ? LITE_BLUR_EXIT : DEFAULT_BLUR_EXIT;
}

function getNumericTransitionDelay(value: Transition): number {
  return parseTransitionTiming(value).delay ?? 0;
}

function buildBlurTransition(transition: Transition | undefined, delayMs: number): Transition {
  const base = transition ?? DEFAULT_BLUR_TRANSITION;
  const extraDelay = delayMs > 0 ? delayMs / 1000 : 0;

  if (extraDelay === 0) return base;

  const baseDelay = getNumericTransitionDelay(base);

  return { ...base, delay: baseDelay + extraDelay };
}

function BlurInView({
  initialBlur = DEFAULT_INITIAL_BLUR_PX,
  blur = 0,
  delay = 0,
  inViewMargin = "0px",
  inViewOnce = true,
  isLiteTier,
  transition,
  exit,
  className,
  style,
  children,
  ...props
}: Omit<BlurProps, "inView"> & { isLiteTier: boolean }) {
  const ref = React.useRef<HTMLDivElement | null>(null);

  const isInView = useInView(ref, {
    once: inViewOnce,
    margin: inViewMargin,
  });

  const safeInitialBlur = Math.min(Math.max(0, initialBlur), MAX_BLUR_PX);
  const resolvedTransition = buildBlurTransition(transition, delay);

  return (
    <m.div
      ref={ref}
      initial={
        isLiteTier ? LITE_BLUR_INITIAL : { opacity: 0.01, filter: `blur(${safeInitialBlur}px)` }
      }
      animate={
        isInView
          ? isLiteTier
            ? LITE_BLUR_ANIMATE
            : {
                opacity: 1,
                filter: `blur(${blur}px)`,
                transitionEnd: {
                  filter: blur === 0 ? "none" : `blur(${blur}px)`,
                  willChange: "auto",
                },
              }
          : false
      }
      exit={exit ?? resolveBlurExit(transition, isLiteTier)}
      transition={resolvedTransition}
      className={cn(className)}
      {...(isLiteTier
        ? style !== undefined
          ? { style }
          : {}
        : {
            style: {
              willChange: "filter, opacity",
              backfaceVisibility: "hidden" as const,
              ...style,
            },
          })}
      {...props}
    >
      {children}
    </m.div>
  );
}

/**
 * Full-fidelity, GPU-composited `Blur` primitive built directly on `m.div` (`LazyMotion`).
 *
 * Keeps the complete optical focus-in quality (`8px` default blur over `0.34s` ease-out) while
 * eliminating `@animate-ui/react`'s per-instance `<ReducedMotionConfig>`, idle `IntersectionObserver`,
 * JS spring ticks, and lingering `filter: blur(0px)` VRAM textures (releasing `filter: none` +
 * `willChange: auto` immediately upon completion).
 */
function Blur({
  initialBlur = DEFAULT_INITIAL_BLUR_PX,
  blur = 0,
  delay = 0,
  inView = false,
  inViewMargin = "0px",
  inViewOnce = true,
  transition,
  exit,
  className,
  style,
  children,
  ...props
}: BlurProps) {
  const reduceMotion = useDashboardReducedMotion();
  const isLiteTier = useIsLitePerformanceTier();

  if (reduceMotion) {
    return (
      <m.div
        {...props}
        {...(className !== undefined ? { className } : {})}
        {...(style !== undefined ? { style } : {})}
        initial={false}
        exit={exit ?? REDUCED_BLUR_EXIT}
        transition={ZERO_DURATION_TRANSITION}
      >
        {children}
      </m.div>
    );
  }

  if (inView) {
    return (
      <BlurInView
        initialBlur={initialBlur}
        blur={blur}
        delay={delay}
        inViewMargin={inViewMargin}
        inViewOnce={inViewOnce}
        isLiteTier={isLiteTier}
        {...(transition !== undefined ? { transition } : {})}
        {...(exit !== undefined ? { exit } : {})}
        {...(className !== undefined ? { className } : {})}
        {...(style !== undefined ? { style } : {})}
        {...props}
      >
        {children}
      </BlurInView>
    );
  }

  const skipMountAnim = props.initial === false;
  const safeInitialBlur = Math.min(Math.max(0, initialBlur), MAX_BLUR_PX);
  const resolvedTransition = buildBlurTransition(transition, delay);

  return (
    <m.div
      initial={
        isLiteTier ? LITE_BLUR_INITIAL : { opacity: 0.01, filter: `blur(${safeInitialBlur}px)` }
      }
      animate={
        isLiteTier
          ? LITE_BLUR_ANIMATE
          : {
              opacity: 1,
              filter: `blur(${blur}px)`,
              transitionEnd: {
                filter: blur === 0 ? "none" : `blur(${blur}px)`,
                willChange: "auto",
              },
            }
      }
      exit={exit ?? resolveBlurExit(transition, isLiteTier)}
      transition={resolvedTransition}
      className={cn(className)}
      {...(skipMountAnim || isLiteTier
        ? style !== undefined
          ? { style }
          : {}
        : {
            style: {
              willChange: "filter, opacity",
              backfaceVisibility: "hidden" as const,
              ...style,
            },
          })}
      {...props}
    >
      {children}
    </m.div>
  );
}

export { Blur };
