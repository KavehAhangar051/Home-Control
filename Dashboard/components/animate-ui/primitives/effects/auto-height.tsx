"use client";

import {
  AutoHeight as AnimateAutoHeight,
  type AutoHeightProps,
} from "@animate-ui/react/primitives/effects/auto-height";
import { useReducedMotion } from "motion/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { cn } from "@/lib/utils";

/**
 * Dashboard wrapper around `@animate-ui/react`'s `AutoHeight` primitive.
 * Uses ResizeObserver + device-pixel snapping to smoothly spring-animate container height
 * changes without a mount-time 0px flash (`initial={false}` by default) and snaps instantly
 * when animations are disabled or reduced motion is active.
 */
function AutoHeight({ initial = false, transition, className, ...props }: AutoHeightProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  return (
    <AnimateAutoHeight
      initial={initial}
      transition={reduceMotion ? { duration: 0 } : transition}
      className={cn("transform-gpu [backface-visibility:hidden]", className)}
      {...props}
    />
  );
}

export { AutoHeight, type AutoHeightProps };
