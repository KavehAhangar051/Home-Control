"use client";

import type { HTMLMotionProps, TargetAndTransition, Transition } from "motion/react";
import { m, useInView } from "motion/react";
import * as React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DURATION, EASE_OUT } from "@/lib/ease";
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

export interface EffectsProps extends Omit<EffectProps, "children"> {
  children: React.ReactNode;
  /** Stagger step in milliseconds between siblings. Default: `0`. */
  holdDelay?: number;
}

const DEFAULT_SLIDE_OFFSET = 18;
const DEFAULT_BLUR_PX = 8;
const MAX_BLUR_PX = 16;
const MAX_STAGGER_BUDGET_MS = 480;

const DEFAULT_EFFECT_TRANSITION: Transition = {
  duration: 0.32,
  ease: EASE_OUT,
};

const DEFAULT_EFFECT_EXIT_TRANSITION: Transition = {
  duration: 0.18,
  ease: EASE_OUT,
};

function resolveEffectExitTransition(transition: Transition | undefined): Transition {
  if (
    transition &&
    typeof transition === "object" &&
    "duration" in transition &&
    isJsonNumber(transition.duration)
  ) {
    const scaled = Number((transition.duration * DURATION.exitRatio).toFixed(3));

    return {
      duration: Math.min(0.18, Math.max(0.06, scaled)),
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
  transition?: Transition;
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

  if (Object.keys(exit).length === 0) {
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

function hasNumericTransitionDelay(value: Transition): value is Transition & { delay: number } {
  return (
    typeof value === "object" && value !== null && "delay" in value && isJsonNumber(value.delay)
  );
}

function buildEffectTransition(transition: Transition | undefined, delayMs: number): Transition {
  const base = transition ?? DEFAULT_EFFECT_TRANSITION;
  const extraDelay = delayMs > 0 ? delayMs / 1000 : 0;

  if (extraDelay === 0) return base;

  const baseDelay = hasNumericTransitionDelay(base) ? base.delay : 0;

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

  if (reduceMotion) {
    return (
      <m.div
        {...props}
        className={cn(className)}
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
      <EffectInView
        blur={blur}
        slide={slide}
        fade={fade}
        zoom={zoom}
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
    fade,
    zoom,
    blur,
    transition,
  });

  return (
    <m.div
      initial={hidden}
      animate={visible}
      exit={exit ?? defaultExit}
      transition={buildEffectTransition(transition, delay)}
      className={cn(className)}
      style={
        skipMountAnim
          ? style
          : {
              willChange,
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

/**
 * Staggered `Effects` container with crisp sibling choreography (capped under 480ms).
 */
function Effects({ children, delay = 0, holdDelay = 0, ...props }: EffectsProps) {
  const items = React.Children.toArray(children);

  const cappedHold =
    items.length > 1 && holdDelay > 0
      ? Math.min(holdDelay, Math.floor(MAX_STAGGER_BUDGET_MS / (items.length - 1)))
      : holdDelay;

  return (
    <>
      {items.map((child, index) => (
        <Effect
          key={React.isValidElement(child) && child.key != null ? child.key : index}
          delay={delay + index * cappedHold}
          {...props}
        >
          {child}
        </Effect>
      ))}
    </>
  );
}

export { Effect, Effects };
