import type { MacroInputEvent } from "./macroEngine.types";

const MAX_DASHBOARD_INPUT_EVENTS = 64;
const MAX_EVENT_AGE_MS = 60 * 60 * 1000;

let recentInputEvents: MacroInputEvent[] = [];

function pruneExpiredEvents(nowMs: number): void {
  const cutoff = nowMs - MAX_EVENT_AGE_MS;

  if (recentInputEvents.length === 0) return;

  recentInputEvents = recentInputEvents.filter(
    (event) =>
      Number.isFinite(event.timestamp) && event.timestamp >= cutoff && event.timestamp <= nowMs,
  );
}

export function recordDashboardInputEvent(event: MacroInputEvent): void {
  if (!event.sourcePin || !Number.isFinite(event.timestamp)) return;

  const next = [...recentInputEvents, event];
  recentInputEvents =
    next.length > MAX_DASHBOARD_INPUT_EVENTS
      ? next.slice(next.length - MAX_DASHBOARD_INPUT_EVENTS)
      : next;
}

export function getDashboardInputEvents(nowMs = Date.now()): readonly MacroInputEvent[] {
  pruneExpiredEvents(nowMs);

  return recentInputEvents;
}

export function clearDashboardInputEvents(): void {
  recentInputEvents = [];
}
