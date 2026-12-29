"use client";

import type { HTMLMotionProps, Transition } from "motion/react";
import { m, useInView } from "motion/react";
import * as React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { EASE_OUT } from "@/lib/ease";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { cn } from "@/lib/utils";
import {
  buildDelayedTransition,
  resolveScaledExitDuration,
} from "./transitionTiming";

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

const LITE_BLUR_INITIAL = { opacity: 0.01, y: 4 } as const;
const LITE_BLUR_ANIMATE = { opacity: 1, y: 0 } as const;

const LITE_BLUR_EXIT = {
  opacity: 0,
  transition: { duration: 0.14, ease: EASE_OUT },
} as const;

const REDUCED_BLUR_EXIT = { opacity: 0, transition: { duration: 0 } } as const;
const ZERO_DURATION_TRANSITION = { duration: 0 } as const;

function resolveBlurExit(transition: Transition | undefined, isLiteTier: boolean) {
  const duration = resolveScaledExitDuration(transition);

  if (duration === undefined) {
    return isLiteTier ? LITE_BLUR_EXIT : DEFAULT_BLUR_EXIT;
  }

  if (isLiteTier) {
    return {
      opacity: 0,
      transition: { duration, ease: EASE_OUT },
    } as const;
  }

  return {
    opacity: 0,
    filter: "blur(6px)",
    transition: { duration, ease: EASE_OUT },
  } as const;
}

function buildBlurTransition(transition: Transition | undefined, delayMs: number): Transition {
  return buildDelayedTransition(transition, DEFAULT_BLUR_TRANSITION, delayMs);
}

function resolveBlurTargets(initialBlur: number, blur: number, isLiteTier: boolean) {
  if (isLiteTier) {
    return {
      initial: LITE_BLUR_INITIAL,
      animate: LITE_BLUR_ANIMATE,
    };
  }

  const safeInitialBlur = Math.min(Math.max(0, initialBlur), MAX_BLUR_PX);

  return {
    initial: { opacity: 0.01, filter: `blur(${safeInitialBlur}px)` },
    animate: {
      opacity: 1,
      filter: `blur(${blur}px)`,
      transitionEnd: {
        filter: blur === 0 ? "none" : `blur(${blur}px)`,
        willChange: "auto",
      },
    },
  };
}

function resolveBlurStyle(skipGpuHint: boolean, style: BlurProps["style"]): BlurProps["style"] {
  if (skipGpuHint) return style;

  return {
    willChange: "filter, opacity",
    backfaceVisibility: "hidden",
    ...style,
  };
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

  const targets = resolveBlurTargets(initialBlur, blur, isLiteTier);
  const resolvedTransition = buildBlurTransition(transition, delay);
  const resolvedStyle = resolveBlurStyle(isLiteTier, style);

  return (
    <m.div
      ref={ref}
      initial={targets.initial}
      animate={isInView ? targets.animate : false}
      exit={exit ?? resolveBlurExit(transition, isLiteTier)}
      transition={resolvedTransition}
      className={cn(className)}
      {...(resolvedStyle !== undefined ? { style: resolvedStyle } : {})}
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
  const targets = resolveBlurTargets(initialBlur, blur, isLiteTier);
  const resolvedTransition = buildBlurTransition(transition, delay);
  const resolvedStyle = resolveBlurStyle(skipMountAnim || isLiteTier, style);

  return (
    <m.div
      initial={targets.initial}
      animate={targets.animate}
      exit={exit ?? resolveBlurExit(transition, isLiteTier)}
      transition={resolvedTransition}
      className={cn(className)}
      {...(resolvedStyle !== undefined ? { style: resolvedStyle } : {})}
      {...props}
    >
      {children}
    </m.div>
  );
}

export { Blur };
