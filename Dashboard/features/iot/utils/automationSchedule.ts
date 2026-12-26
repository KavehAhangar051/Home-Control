/**
 * Schedule predicates for automations.
 *
 * An automation's `targetTimestamp` is the timer's epoch-ms deadline; `time`/`days` describe the
 * recurring wall-clock schedule. Both halves of the drawer (the list and the edit form) need to
 * agree on what "this is a pending one-shot timer" means, so the rule lives here once.
 */

/** Whether a stored timestamp is a timer deadline that is still in the future. */
export function isPendingTimerTimestamp(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}
