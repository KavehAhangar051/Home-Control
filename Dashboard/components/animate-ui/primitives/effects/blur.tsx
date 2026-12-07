"use client";

import type { HTMLMotionProps, Transition } from "motion/react";
import { m, useInView } from "motion/react";
import * as React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DURATION, EASE_OUT } from "@/lib/ease";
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
  duration: 0.34,
  ease: EASE_OUT,
};

const DEFAULT_BLUR_EXIT = {
  opacity: 0,
  filter: "blur(6px)",
  transition: { duration: 0.18, ease: EASE_OUT },
} as const;

function resolveBlurExit(transition: Transition | undefined) {
  if (
    transition &&
    typeof transition === "object" &&
    "duration" in transition &&
    isJsonNumber(transition.duration)
  ) {
    const scaled = Number((transition.duration * DURATION.exitRatio).toFixed(3));

    return {
      opacity: 0,
      filter: "blur(6px)",
      transition: { duration: Math.min(0.18, Math.max(0.06, scaled)), ease: EASE_OUT },
    } as const;
  }

  return DEFAULT_BLUR_EXIT;
}

function hasNumericTransitionDelay(value: Transition): value is Transition & { delay: number } {
  return (
    typeof value === "object" && value !== null && "delay" in value && isJsonNumber(value.delay)
  );
}

function buildBlurTransition(transition: Transition | undefined, delayMs: number): Transition {
  const base = transition ?? DEFAULT_BLUR_TRANSITION;
  const extraDelay = delayMs > 0 ? delayMs / 1000 : 0;

  if (extraDelay === 0) return base;

  const baseDelay = hasNumericTransitionDelay(base) ? base.delay : 0;

  return { ...base, delay: baseDelay + extraDelay };
}

function BlurInView({
  initialBlur = DEFAULT_INITIAL_BLUR_PX,
  blur = 0,
  delay = 0,
  inViewMargin = "0px",
  inViewOnce = true,
  transition,
  exit,
  className,
  style,
  children,
  ...props
}: Omit<BlurProps, "inView">) {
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
      initial={{ opacity: 0.01, filter: `blur(${safeInitialBlur}px)` }}
      animate={
        isInView
          ? {
              opacity: 1,
              filter: `blur(${blur}px)`,
              transitionEnd: {
                filter: blur === 0 ? "none" : `blur(${blur}px)`,
                willChange: "auto",
              },
            }
          : undefined
      }
      exit={exit ?? resolveBlurExit(transition)}
      transition={resolvedTransition}
      className={cn(className)}
      style={{
        willChange: "filter, opacity",
        backfaceVisibility: "hidden",
        ...style,
      }}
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

  if (reduceMotion) {
    return (
      <m.div
        {...props}
        className={className}
        style={style}
        initial={false}
        animate={undefined}
        exit={exit ?? { opacity: 0, transition: { duration: 0 } }}
        transition={{ duration: 0 }}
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
        transition={transition}
        exit={exit}
        className={className}
        style={style}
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
      initial={{ opacity: 0.01, filter: `blur(${safeInitialBlur}px)` }}
      animate={{
        opacity: 1,
        filter: `blur(${blur}px)`,
        transitionEnd: {
          filter: blur === 0 ? "none" : `blur(${blur}px)`,
          willChange: "auto",
        },
      }}
      exit={exit ?? resolveBlurExit(transition)}
      transition={resolvedTransition}
      className={cn(className)}
      style={
        skipMountAnim
          ? style
          : {
              willChange: "filter, opacity",
              backfaceVisibility: "hidden",
              ...style,
            }
      }
      {...props}
    >
      {children}
    </m.div>
  );
}

export { Blur };
