import type { Transition } from "motion/react";
import { DURATION } from "@/lib/ease";
import { isJsonNumber } from "@/lib/json";

interface TransitionTiming {
  duration?: number;
  delay?: number;
}

/** Extracts numeric `duration` and `delay` fields from a Motion transition object. */
export function parseTransitionTiming(value: Transition | undefined): TransitionTiming {
  if (value == null) return {};

  const duration = Object.getOwnPropertyDescriptor(value, "duration")?.value;
  const delay = Object.getOwnPropertyDescriptor(value, "delay")?.value;
  const timing: TransitionTiming = {};

  if (isJsonNumber(duration)) timing.duration = duration;

  if (isJsonNumber(delay)) timing.delay = delay;

  return timing;
}

/** Scales an entrance duration into the bounded `[0.06s, 0.18s]` exit range. */
export function resolveScaledExitDuration(transition: Transition | undefined): number | undefined {
  const { duration } = parseTransitionTiming(transition);

  if (duration === undefined) return undefined;

  const scaled = Math.round(duration * DURATION.exitRatio * 1000) * 0.001;

  return Math.min(0.18, Math.max(0.06, scaled));
}

/** Merges an optional millisecond delay onto a base or default transition. */
export function buildDelayedTransition(
  transition: Transition | undefined,
  defaultTransition: Transition,
  delayMs: number,
): Transition {
  const base = transition ?? defaultTransition;
  const extraDelay = delayMs > 0 ? delayMs / 1000 : 0;

  if (extraDelay === 0) return base;

  const baseDelay = parseTransitionTiming(base).delay ?? 0;

  return { ...base, delay: baseDelay + extraDelay };
}

