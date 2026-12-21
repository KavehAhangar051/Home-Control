export const DURATION = {
  instant: 0.08,
  fast: 0.16,
  quick: 0.18,
  normal: 0.24,
  standard: 0.28,
  slow: 0.36,
  drawer: 0.32,
  panel: 0.3,
} as const;

export const EXIT_DURATION = {
  fast: 0.12,
  quick: 0.14,
  normal: 0.18,
  standard: 0.2,
  slow: 0.26,
} as const;

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_IN_OUT = [0.4, 0, 0.2, 1] as const;
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

export const CSS_EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
export const CSS_EASE_DRAWER = "cubic-bezier(0.32, 0.72, 0, 1)";

export const SPRING_PRESS = { type: "spring" as const, stiffness: 520, damping: 32, mass: 0.8 };
export const SPRING_BOUNCE = { type: "spring" as const, stiffness: 420, damping: 24, mass: 0.9 };
export const SPRING_GLIDE = { type: "spring" as const, stiffness: 320, damping: 30, mass: 1 };
export const SPRING_LAYOUT = { type: "spring" as const, stiffness: 380, damping: 34, mass: 0.9 };
export const SPRING_MORPH = { type: "spring" as const, stiffness: 360, damping: 30, mass: 0.9 };
export const SPRING_PANEL = { type: "spring" as const, stiffness: 340, damping: 32, mass: 0.95 };
export const SPRING_SWAP = { type: "spring" as const, stiffness: 440, damping: 30, mass: 0.85 };

export const TRANSITION_ENTER_QUICK = { duration: DURATION.quick, ease: EASE_OUT };
export const TRANSITION_ENTER_STANDARD = { duration: DURATION.standard, ease: EASE_OUT };
export const TRANSITION_EXIT_QUICK = { duration: EXIT_DURATION.quick, ease: EASE_IN_OUT };
export const TRANSITION_EXIT_STANDARD = { duration: EXIT_DURATION.standard, ease: EASE_IN_OUT };
export const TRANSITION_BACKDROP_ENTER = { duration: 0.22, ease: EASE_OUT };
export const TRANSITION_BACKDROP_EXIT = { duration: 0.16, ease: EASE_IN_OUT };

export const ERROR_SHAKE_KEYFRAMES = [0, -6, 6, -4, 4, -2, 2, 0];

export function getStaggerDelay(index: number, step = 0.035, max = 0.35): number {
  return Math.min(Math.max(0, index) * step, max);
}
