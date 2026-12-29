"use client";

import type { HTMLMotionProps, TargetAndTransition, Transition } from "motion/react";
import { m, useInView } from "motion/react";
import * as React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DURATION, EASE_OUT } from "@/lib/ease";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { isJsonNumber } from "@/lib/json";
import { cn } from "@/lib/utils";

export type SlideDirection = "up" | "down" | "left" | "right";

export type EffectSlide = boolean | { direction?: SlideDirection; offset?: number };

export type EffectFade = boolean | { initialOpacity?: number; opacity?: number };

export type EffectZoom = boolean | { initialScale?: number; scale?: number };

export type EffectBlur = boolean | { initialBlur?: number; blur?: number };

type InViewMargin = NonNullable<Parameters<typeof useInView>[1]>["margin"];

export interface EffectProps extends HTMLMotionProps<"div"> {
  /** Composable directional translation (GPU translate3d). */
  slide?: EffectSlide;
  /** Composable opacity fade (GPU compositor). */
  fade?: EffectFade;
  /** Composable scale entrance (GPU scale3d). */
  zoom?: EffectZoom;
  /** Composable optical focus-in blur (released to `filter: none` on completion to free VRAM). */
  blur?: EffectBlur;
  /** Optional delay in milliseconds. Default: `0`. */
  delay?: number;
  /** Trigger animation when entering the viewport instead of immediately on mount. Default: `false`. */
  inView?: boolean;
  /** IntersectionObserver rootMargin when `inView` is enabled. Default: `"0px"`. */
  inViewMargin?: InViewMargin;
  /** Only trigger `inView` once. Default: `true`. */
  inViewOnce?: boolean;
}

const DEFAULT_SLIDE_OFFSET = 18;
const DEFAULT_BLUR_PX = 8;
const MAX_BLUR_PX = 16;

const DEFAULT_EFFECT_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OUT,
};

const DEFAULT_EFFECT_EXIT_TRANSITION: Transition = {
  duration: 0.18,
  ease: EASE_OUT,
};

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

function resolveEffectExitTransition(transition: Transition | undefined): Transition {
  const { duration } = parseTransitionTiming(transition);

  if (duration !== undefined) {
    const scaled = Math.round(duration * DURATION.exitRatio * 1000) * 0.001;
    const clamped = scaled < 0.06 ? 0.06 : scaled > 0.18 ? 0.18 : scaled;

    return {
      duration: clamped,
      ease: EASE_OUT,
    };
  }

  return DEFAULT_EFFECT_EXIT_TRANSITION;
}

function buildEffectTargets(params: {
  slide: EffectSlide;
  fade: EffectFade;
  zoom: EffectZoom;
  blur: EffectBlur;
  transition?: Transition | undefined;
}) {
  const { slide, fade, zoom, blur, transition } = params;
  const hidden: TargetAndTransition = {};
  const visible: TargetAndTransition = {};
  const exit: TargetAndTransition = {};
  const hints: string[] = [];

  if (slide) {
    const direction: SlideDirection = slide === true ? "up" : (slide.direction ?? "up");

    const offset = slide === true ? DEFAULT_SLIDE_OFFSET : (slide.offset ?? DEFAULT_SLIDE_OFFSET);
    const exitOffset = Math.max(4, Math.round(offset * 0.75));

    if (direction === "up" || direction === "down") {
      hidden.y = direction === "down" ? -offset : offset;
      visible.y = 0;
      exit.y = direction === "down" ? -exitOffset : exitOffset;
    } else {
      hidden.x = direction === "right" ? -offset : offset;
      visible.x = 0;
      exit.x = direction === "right" ? -exitOffset : exitOffset;
    }

    hints.push("transform");
  }

  if (fade) {
    const targetInitialOpacity = fade === true ? 0 : (fade.initialOpacity ?? 0);
    hidden.opacity = targetInitialOpacity;
    visible.opacity = fade === true ? 1 : (fade.opacity ?? 1);
    exit.opacity = targetInitialOpacity;
    hints.push("opacity");
  }

  if (zoom) {
    const targetInitialScale = zoom === true ? 0.94 : (zoom.initialScale ?? 0.94);
    hidden.scale = targetInitialScale;
    visible.scale = zoom === true ? 1 : (zoom.scale ?? 1);
    exit.scale = Math.max(0.96, targetInitialScale);

    if (!hints.includes("transform")) hints.push("transform");
  }

  if (blur) {
    const rawInitial = blur === true ? DEFAULT_BLUR_PX : (blur.initialBlur ?? DEFAULT_BLUR_PX);

    const targetBlur = blur === true ? 0 : (blur.blur ?? 0);
    const safeInitial = Math.min(Math.max(0, rawInitial), MAX_BLUR_PX);
    const safeExitBlur = Math.min(safeInitial, 6);
    hidden.filter = `blur(${safeInitial}px)`;
    visible.filter = `blur(${targetBlur}px)`;
    exit.filter = `blur(${safeExitBlur}px)`;
    visible.transitionEnd = {
      filter: targetBlur === 0 ? "none" : `blur(${targetBlur}px)`,
      willChange: "auto",
    };
    hints.push("filter");
  } else {
    visible.transitionEnd = { willChange: "auto" };
  }

  if (
    exit.x === undefined &&
    exit.y === undefined &&
    exit.opacity === undefined &&
    exit.scale === undefined &&
    exit.filter === undefined
  ) {
    exit.opacity = 0;
  }

  exit.transition = resolveEffectExitTransition(transition);

  return {
    hidden,
    visible,
    exit,
    willChange: hints.length > 0 ? hints.join(", ") : "auto",
  };
}

function getNumericTransitionDelay(value: Transition): number {
  return parseTransitionTiming(value).delay ?? 0;
}

function buildEffectTransition(transition: Transition | undefined, delayMs: number): Transition {
  const base = transition ?? DEFAULT_EFFECT_TRANSITION;
  const extraDelay = delayMs > 0 ? delayMs / 1000 : 0;

  if (extraDelay === 0) return base;

  const baseDelay = getNumericTransitionDelay(base);

  return { ...base, delay: baseDelay + extraDelay };
}

function EffectInView({
  blur = false,
  slide = false,
  fade = false,
  zoom = false,
  delay = 0,
  inViewMargin = "0px",
  inViewOnce = true,
  transition,
  exit,
  className,
  style,
  children,
  ...props
}: Omit<EffectProps, "inView">) {
  const ref = React.useRef<HTMLDivElement | null>(null);

  const isInView = useInView(ref, {
    once: inViewOnce,
    margin: inViewMargin,
  });

  const {
    hidden,
    visible,
    exit: defaultExit,
    willChange,
  } = buildEffectTargets({
    slide,
    fade,
    zoom,
    blur,
    transition,
  });

  return (
    <m.div
      ref={ref}
      initial={hidden}
      animate={isInView ? visible : hidden}
      exit={exit ?? defaultExit}
      transition={buildEffectTransition(transition, delay)}
      className={cn(className)}
      style={{
        willChange,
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
 * Full-fidelity composable `Effect` primitive (`fade`, `slide`, `zoom`, `blur`) built directly
 * on `m.div` (`LazyMotion`). Runs off-main-thread GPU WAAPI tweens with zero visual degradation,
 * skips `IntersectionObserver` when `inView` is false, and frees GPU `willChange` + `filter`
 * VRAM layers immediately on animation settle.
 */
function Effect({
  blur = false,
  slide = false,
  fade = false,
  zoom = false,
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
}: EffectProps) {
  const reduceMotion = useDashboardReducedMotion();
  const isLiteTier = useIsLitePerformanceTier();
  const effectiveBlur: EffectBlur = isLiteTier ? false : blur;
  const effectiveFade: EffectFade = isLiteTier && blur && !fade ? true : fade;

  if (reduceMotion) {
    return (
      <m.div
        {...props}
        className={cn(className)}
        {...(style !== undefined ? { style } : {})}
        initial={false}
        exit={exit ?? { opacity: 0, transition: { duration: 0 } }}
        transition={{ duration: 0 }}
      >
        {children}
      </m.div>
    );
  }

  if (inView) {
    return (
      <EffectInView
        blur={effectiveBlur}
        slide={slide}
        fade={effectiveFade}
        zoom={zoom}
        delay={delay}
        inViewMargin={inViewMargin}
        inViewOnce={inViewOnce}
        {...(transition !== undefined ? { transition } : {})}
        {...(exit !== undefined ? { exit } : {})}
        {...(className !== undefined ? { className } : {})}
        {...(style !== undefined ? { style } : {})}
        {...props}
      >
        {children}
      </EffectInView>
    );
  }

  const skipMountAnim = props.initial === false;

  const {
    hidden,
    visible,
    exit: defaultExit,
    willChange,
  } = buildEffectTargets({
    slide,
    fade: effectiveFade,
    zoom,
    blur: effectiveBlur,
    transition,
  });

  return (
    <m.div
      initial={hidden}
      animate={visible}
      exit={exit ?? defaultExit}
      transition={buildEffectTransition(transition, delay)}
      className={cn(className)}
      {...(skipMountAnim
        ? style !== undefined
          ? { style }
          : {}
        : {
            style: {
              willChange,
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

export { Effect };
