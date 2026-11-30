"use client";

import {
  type Blur as EffectBlur,
  Effect as AnimateEffect,
  type EffectProps,
  Effects as AnimateEffects,
  type EffectsProps,
  type Fade as EffectFade,
  type Slide as EffectSlide,
  type SlideDirection,
  type Zoom as EffectZoom,
} from "@animate-ui/react/primitives/effects/effect";
import { useReducedMotion } from "motion/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { cn } from "@/lib/utils";

/**
 * Dashboard wrapper around `@animate-ui/react`'s composable `Effect` primitive
 * (`fade`, `slide`, `zoom`, `blur`). Promotes active motion onto GPU compositor layers
 * and disables blur/slide/zoom choreography when animations are disabled or reduced motion is active.
 */
function Effect({
  blur = false,
  slide = false,
  fade = false,
  zoom = false,
  delay = 0,
  transition,
  className,
  ...props
}: EffectProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  return (
    <AnimateEffect
      blur={reduceMotion ? false : blur}
      slide={reduceMotion ? false : slide}
      zoom={reduceMotion ? false : zoom}
      fade={reduceMotion ? false : fade}
      delay={reduceMotion ? 0 : delay}
      transition={reduceMotion ? { duration: 0 } : transition}
      className={cn("transform-gpu [backface-visibility:hidden]", className)}
      {...props}
    />
  );
}

/**
 * Dashboard wrapper around `@animate-ui/react`'s staggered `Effects` container primitive.
 */
function Effects({
  blur = false,
  slide = false,
  fade = false,
  zoom = false,
  delay = 0,
  holdDelay = 0,
  transition,
  className,
  ...props
}: EffectsProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  return (
    <AnimateEffects
      blur={reduceMotion ? false : blur}
      slide={reduceMotion ? false : slide}
      zoom={reduceMotion ? false : zoom}
      fade={reduceMotion ? false : fade}
      delay={reduceMotion ? 0 : delay}
      holdDelay={reduceMotion ? 0 : holdDelay}
      transition={reduceMotion ? { duration: 0 } : transition}
      className={cn("transform-gpu [backface-visibility:hidden]", className)}
      {...props}
    />
  );
}

export {
  Effect,
  Effects,
  type EffectProps,
  type EffectsProps,
  type EffectBlur,
  type EffectFade,
  type EffectSlide,
  type SlideDirection,
  type EffectZoom,
};
