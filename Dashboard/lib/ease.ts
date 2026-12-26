/**
 * @file lib/ease.ts
 * @description Motion design tokens, easing curves, duration palettes, and physics-based springs.
 * Implements the Corporate/Premium Studio motion personality archetype.
 */

/**
 * Standard duration palette in seconds.
 * Entrances use base durations; exits scale to 65-75% per motion-design guidelines.
 */
export const DURATION = {
  instant: 0.08, // Micro-interactions, tooltips, instant taps (<100ms)
  quick: 0.15, // Icon transitions, button presses, badge reveals
  standard: 0.25, // Cards, view toggles, primary component entrances
  page: 0.35, // --duration-medium: workspace and view-level route transitions
  slow: 0.4, // --duration-slow: modals, overlays, focus mode transitions
  ambient: 2.5, // Continuous breathing and pulse loops
  exitRatio: 0.7, // Exits run at 70% duration of entrance
} as const;

/**
 * Precomputed exit durations (~70% of entrance durations per motion-design rules).
 * UI exits run shorter than entrances and use EASE_OUT so dismissals respond immediately without stalling.
 */
export const EXIT_DURATION = {
  quick: 0.11, // ~70% of 0.15s (popovers, menus, inline reveals)
  standard: 0.18, // ~70% of 0.25s (cards, toasts, floating buttons)
  page: 0.25, // ~70% of 0.35s (view exits)
  slow: 0.28, // ~70% of 0.4s (drawers, modals, full overlays)
} as const;

/**
 * Choreography & Stagger Budget Rules:
 * Total stagger delay across a group must never exceed 500ms (capped at 400ms).
 */
const MAX_STAGGER_BUDGET = 0.2;
const DEFAULT_STAGGER_STEP = 0.04;

/**
 * Computes a bounded stagger delay for list/grid items so the last item
 * never starts more than `maxBudget` seconds after the first.
 */
export function getStaggerDelay(
  index: number,
  step: number = DEFAULT_STAGGER_STEP,
  maxBudget: number = MAX_STAGGER_BUDGET,
): number {
  if (index <= 0 || step <= 0 || maxBudget <= 0) return 0;

  const safeCap = maxBudget < 0.45 ? maxBudget : 0.45;
  const raw = Math.round(index * step * 1000) * 0.001;

  return raw < safeCap ? raw : safeCap;
}

/** Standard horizontal shake keyframes for validation/destructive error feedback */
export const ERROR_SHAKE_KEYFRAMES = [0, -10, 10, -6, 6, 0] as const;

/** Easing curves (cubic-bezier tuples) */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const; // The app curve: matches --ease-smooth-out
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const; // Strong ease-in-out for on-screen movement
export const EASE_AMBIENT = [0.37, 0, 0.63, 1] as const; // Continuous ambient loops
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const; // Bottom drawer/panel reveal

/** CSS string representations for inline styles, WAAPI keyframes, and dynamic stylesheets */
export const CSS_EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
export const CSS_EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
export const CSS_EASE_DRAWER = "cubic-bezier(0.32, 0.72, 0, 1)";

/**
 * Physics-based spring configurations
 */

/** Press feedback on buttons and interactive surfaces (snappy settle) */
export const SPRING_PRESS = {
  type: "spring",
  stiffness: 480,
  damping: 28,
  mass: 0.5,
} as const;

/** Content swaps — label/icon slots trading places inside a control */
export const SPRING_SWAP = {
  type: "spring",
  stiffness: 460,
  damping: 30,
  mass: 0.55,
} as const;

/** Overlay panel entrances — modals and dialogs with smooth landing */
export const SPRING_PANEL = {
  type: "spring",
  stiffness: 360,
  damping: 32,
  mass: 0.6,
} as const;

/** Shared-layout glides — pills, indicators and panels morphing between positions */
export const SPRING_LAYOUT = {
  type: "spring",
  stiffness: 340,
  damping: 28,
  mass: 0.6,
} as const;

/** Morph Select surface transition, tuned for snappy < 300ms dropdown unfolds. */
export const SPRING_MORPH = {
  type: "spring",
  duration: 0.25,
  bounce: 0.12,
} as const;

/** Dock magnification physics matching Apple HIG spring guidelines */
/** Bouncy feedback for success badge pop and delightful confirmations */
export const SPRING_BOUNCE = {
  type: "spring",
  stiffness: 320,
  damping: 16,
  mass: 0.5,
} as const;

/** Cursor-follow physics for decorative mouse tracking (magnetic, tilt, dock) */
export const SPRING_MOUSE = {
  stiffness: 200,
  damping: 15,
  mass: 0.3,
} as const;

/** Dragged handles and fills — critically damped config without rebounding */
export const SPRING_GLIDE = {
  stiffness: 700,
  damping: 50,
  mass: 0.5,
} as const;

/**
 * Computes an exit duration scaled to DURATION.exitRatio (70% of entrance duration).
 * Enforces the motion-design rule that exits must be faster than entrances.
 */
function getExitDuration(enterDurationSeconds: number): number {
  return Math.round(enterDurationSeconds * DURATION.exitRatio * 1000) * 0.001;
}

/** Pre-configured directional transitions for popovers, menus, cards, modals, and accordions */
export const TRANSITION_ENTER_QUICK = {
  duration: DURATION.quick,
  ease: EASE_OUT,
} as const;

export const TRANSITION_EXIT_QUICK = {
  duration: getExitDuration(DURATION.quick),
  ease: EASE_OUT,
} as const;

export const TRANSITION_ENTER_STANDARD = {
  duration: DURATION.standard,
  ease: EASE_OUT,
} as const;

export const TRANSITION_EXIT_STANDARD = {
  duration: getExitDuration(DURATION.standard),
  ease: EASE_OUT,
} as const;

export const TRANSITION_BACKDROP_ENTER = {
  duration: 0.2,
  ease: EASE_OUT,
} as const;

export const TRANSITION_BACKDROP_EXIT = {
  duration: 0.14,
  ease: EASE_OUT,
} as const;
