import type { MacroInputEvent } from "./macroEngine.types";

const MAX_RETAINED_INPUT_EVENTS = 512;
const INPUT_EVENT_RETENTION_MS = 60 * 60 * 1000;
const DOUBLE_CLICK_WINDOW_MS = 400;
const HOLD_THRESHOLDS_SEC = [3, 5, 10] as const;

interface ActiveInputTransition {
  expectedState: boolean;
  startedAt: number;
  emittedHoldEvents: Set<number>;
}

type InputStateTransitionTimes = Partial<Record<"true" | "false", number>>;

const recentEvents: MacroInputEvent[] = [];
const activeTransitions = new Map<string, ActiveInputTransition>();
const lastTransitions = new Map<string, InputStateTransitionTimes>();

function pruneEvents(now: number): void {
  const cutoff = now - INPUT_EVENT_RETENTION_MS;
  let firstRetained = 0;

  while (firstRetained < recentEvents.length && recentEvents[firstRetained].timestamp < cutoff) {
    firstRetained += 1;
  }

  if (firstRetained > 0) recentEvents.splice(0, firstRetained);

  if (recentEvents.length > MAX_RETAINED_INPUT_EVENTS) {
    recentEvents.splice(0, recentEvents.length - MAX_RETAINED_INPUT_EVENTS);
  }
}

function appendEvent(
  sourcePin: string,
  expectedState: boolean,
  eventHoldTime: number,
  timestamp: number,
): void {
  if (!sourcePin || !Number.isFinite(timestamp)) return;
  recentEvents.push({ sourcePin, expectedState, eventHoldTime, timestamp });
  pruneEvents(timestamp);
}

function finalizeHold(pin: string, active: ActiveInputTransition, now: number): void {
  const heldMs = Math.max(0, now - active.startedAt);

  for (const thresholdSec of HOLD_THRESHOLDS_SEC) {
    if (heldMs >= thresholdSec * 1000 && !active.emittedHoldEvents.has(thresholdSec)) {
      appendEvent(pin, active.expectedState, thresholdSec, active.startedAt + thresholdSec * 1000);
      active.emittedHoldEvents.add(thresholdSec);
    }
  }
}

/**
 * Records digital input transitions observed by the open Dashboard.
 * Sensor and ordinary switch edges are instantaneous; push-button transitions
 * additionally produce double-click and completed-hold gestures in a bounded journal.
 */
export function recordDashboardInputTransition(
  sourcePin: string,
  nextState: boolean,
  timestamp = Date.now(),
  isSensor = false,
  isPushButton = false,
): void {
  const pin = sourcePin.trim();

  if (!pin || !Number.isFinite(timestamp)) return;

  const active = activeTransitions.get(pin);

  if (active && !isSensor) finalizeHold(pin, active, timestamp);

  appendEvent(pin, nextState, 0, timestamp);

  if (isSensor || !isPushButton) {
    activeTransitions.delete(pin);
    lastTransitions.delete(pin);

    return;
  }

  const stateKey = nextState ? "true" : "false";
  const previousTimes = lastTransitions.get(pin) ?? {};
  const previousTimestamp = previousTimes[stateKey];

  // Two press edges have the same electrical state. Tracking each polarity
  // separately supports both active-high and active-low push buttons.
  if (
    previousTimestamp !== undefined &&
    timestamp >= previousTimestamp &&
    timestamp - previousTimestamp <= DOUBLE_CLICK_WINDOW_MS
  ) {
    appendEvent(pin, nextState, -1, timestamp);
  }

  lastTransitions.set(pin, { ...previousTimes, [stateKey]: timestamp });
  activeTransitions.set(pin, {
    expectedState: nextState,
    startedAt: timestamp,
    emittedHoldEvents: new Set(),
  });
}

/** Returns recent transitions and materializes hold gestures still in progress. */
export function getDashboardInputEvents(now = Date.now()): readonly MacroInputEvent[] {
  for (const [pin, active] of activeTransitions) {
    finalizeHold(pin, active, now);
  }

  pruneEvents(now);

  return recentEvents.slice();
}

/** Clears the in-memory input journal (useful for logout and deterministic tests). */
export function clearDashboardInputEvents(): void {
  recentEvents.length = 0;
  activeTransitions.clear();
  lastTransitions.clear();
}
