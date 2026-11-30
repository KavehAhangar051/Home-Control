"use client";

import {
  Blur as AnimateBlur,
  type BlurListProps,
  type BlurProps,
  Blurs as AnimateBlurs,
} from "@animate-ui/react/primitives/effects/blur";
import { useReducedMotion } from "motion/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { cn } from "@/lib/utils";

/**
 * Dashboard wrapper around `@animate-ui/react`'s `Blur` primitive.
 * Keeps optical focus-in reveals GPU-promoted and disables `filter: blur(...)`
 * animations cleanly whenever dashboard animations are off or OS reduced motion is active.
 */
function Blur({
  initialBlur = 8,
  blur = 0,
  delay = 0,
  transition,
  className,
  ...props
}: BlurProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  return (
    <AnimateBlur
      initialBlur={reduceMotion ? blur : initialBlur}
      blur={blur}
      delay={reduceMotion ? 0 : delay}
      transition={reduceMotion ? { duration: 0 } : transition}
      className={cn("transform-gpu [backface-visibility:hidden]", className)}
      {...props}
    />
  );
}

/**
 * Dashboard wrapper around `@animate-ui/react`'s staggered `Blurs` list primitive.
 */
function Blurs({
  initialBlur = 8,
  blur = 0,
  delay = 0,
  holdDelay = 0,
  transition,
  className,
  ...props
}: BlurListProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  return (
    <AnimateBlurs
      initialBlur={reduceMotion ? blur : initialBlur}
      blur={blur}
      delay={reduceMotion ? 0 : delay}
      holdDelay={reduceMotion ? 0 : holdDelay}
      transition={reduceMotion ? { duration: 0 } : transition}
      className={cn("transform-gpu [backface-visibility:hidden]", className)}
      {...props}
    />
  );
}

export { Blur, Blurs, type BlurProps, type BlurListProps };
