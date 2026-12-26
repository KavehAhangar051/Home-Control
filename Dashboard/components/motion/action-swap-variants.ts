/**
 * @file components/motion/action-swap-variants.ts
 * @description Pure GPU-composited animation variants (transform & opacity) for action-swap motion components.
 */

import type { Variants } from "motion/react";
import { EASE_OUT, EXIT_DURATION, SPRING_SWAP } from "@/lib/ease";

/** Animations with a single-element variant set (cascade animates per letter). */
export type CoreAnimation = "blur" | "roll";

const ICON_BLUR_TRANSITION = { type: "spring", duration: 0.24, bounce: 0 } as const;

const ICON_BLUR_EXIT_TRANSITION = { duration: EXIT_DURATION.quick, ease: EASE_OUT } as const;

const ROLL_TRANSITION = SPRING_SWAP;

const ROLL_EXIT_TRANSITION = { duration: EXIT_DURATION.quick, ease: EASE_OUT } as const;

export const ICON_VARIANTS: Record<CoreAnimation, Variants> = {
  blur: {
    initial: { opacity: 0, scale: 0.92 },
    animate: { opacity: 1, scale: 1, transition: ICON_BLUR_TRANSITION },
    exit: { opacity: 0, scale: 0.92, transition: ICON_BLUR_EXIT_TRANSITION },
  },
  roll: {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0, transition: ROLL_TRANSITION },
    exit: { opacity: 0, y: -12, transition: ROLL_EXIT_TRANSITION },
  },
};
