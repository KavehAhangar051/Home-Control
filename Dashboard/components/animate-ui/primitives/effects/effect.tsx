"use client";

import type { HTMLMotionProps, TargetAndTransition, Transition } from "motion/react";
import { m, useInView, useReducedMotion } from "motion/react";
import * as React from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

export type SlideDirection = "up" | "down" | "left" | "right";
export type EffectSlide = boolean | { direction?: SlideDirection; offset?: number };
export type EffectFade = boolean | { initialOpacity?: number; opacity?: number };
export type EffectZoom = boolean | { initialScale?: number; scale?: number };
export type EffectBlur = boolean | { initialBlur?: number; blur?: number };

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
  inViewMargin?: string;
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

function buildEffectTargets(params: {
  slide: EffectSlide;
  fade: EffectFade;
  zoom: EffectZoom;
  blur: EffectBlur;
}): {
  hidden: TargetAndTransition;
  visible: TargetAndTransition;
  willChange: string;
} {
  const { slide, fade, zoom, blur } = params;
  const hidden: TargetAndTransition = {};
  const visible: TargetAndTransition = {};
  const hints: string[] = [];

  if (slide) {
    const direction: SlideDirection = typeof slide === "boolean" ? "up" : (slide.direction ?? "up");
    const offset =
      typeof slide === "boolean" ? DEFAULT_SLIDE_OFFSET : (slide.offset ?? DEFAULT_SLIDE_OFFSET);
    if (direction === "up" || direction === "down") {
      hidden.y = direction === "down" ? -offset : offset;
      visible.y = 0;
    } else {
      hidden.x = direction === "right" ? -offset : offset;
      visible.x = 0;
    }
    hints.push("transform");
  }

  if (fade) {
    hidden.opacity = typeof fade === "boolean" ? 0 : (fade.initialOpacity ?? 0);
    visible.opacity = typeof fade === "boolean" ? 1 : (fade.opacity ?? 1);
    hints.push("opacity");
  }

  if (zoom) {
    hidden.scale = typeof zoom === "boolean" ? 0.94 : (zoom.initialScale ?? 0.94);
    visible.scale = typeof zoom === "boolean" ? 1 : (zoom.scale ?? 1);
    if (!hints.includes("transform")) hints.push("transform");
  }

  if (blur) {
    const rawInitial =
      typeof blur === "boolean" ? DEFAULT_BLUR_PX : (blur.initialBlur ?? DEFAULT_BLUR_PX);
    const targetBlur = typeof blur === "boolean" ? 0 : (blur.blur ?? 0);
    const safeInitial = Math.min(Math.max(0, rawInitial), MAX_BLUR_PX);
    hidden.filter = `blur(${safeInitial}px)`;
    visible.filter = `blur(${targetBlur}px)`;
    visible.transitionEnd = {
      filter: targetBlur === 0 ? "none" : `blur(${targetBlur}px)`,
      willChange: "auto",
    };
    hints.push("filter");
  } else {
    visible.transitionEnd = { willChange: "auto" };
  }

  return {
    hidden,
    visible,
    willChange: hints.length > 0 ? hints.join(", ") : "auto",
  };
}

function buildEffectTransition(transition: Transition | undefined, delayMs: number): Transition {
  const base = transition ?? DEFAULT_EFFECT_TRANSITION;
  const extraDelay = delayMs > 0 ? delayMs / 1000 : 0;
  if (extraDelay === 0) return base;
  const baseDelay =
    typeof base === "object" && "delay" in base && typeof base.delay === "number" ? base.delay : 0;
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
  className,
  style,
  children,
  ...props
}: Omit<EffectProps, "inView">) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const isInView = useInView(ref, {
    once: inViewOnce,
    margin: inViewMargin as Parameters<typeof useInView>[1] extends { margin?: infer M }
      ? M
      : never,
  });

  const { hidden, visible, willChange } = buildEffectTargets({
    slide,
    fade,
    zoom,
    blur,
  });

  return (
    <m.div
      ref={ref}
      initial={hidden}
      animate={isInView ? visible : hidden}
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
  className,
  style,
  children,
  ...props
}: EffectProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  if (reduceMotion) {
    return (
      <div className={className} style={style as React.CSSProperties}>
        {children as React.ReactNode}
      </div>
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
        className={className}
        style={style}
        {...props}
      >
        {children}
      </EffectInView>
    );
  }

  const skipMountAnim = props.initial === false;
  const { hidden, visible, willChange } = buildEffectTargets({
    slide,
    fade,
    zoom,
    blur,
  });

  return (
    <m.div
      initial={hidden}
      animate={visible}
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
