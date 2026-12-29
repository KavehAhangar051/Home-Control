/**
 * @file features/iot/utils/analog/analogRuleLimits.ts
 * @description Rule-engine limits and hold/repeat trigger timing helpers shared
 * with analog range rules.
 */

import {
  GENERATED_PROTOCOL_BOUNDS,
  GENERATED_PROTOCOL_SENTINELS,
} from "@/features/iot/services/mqtt/protocol.generated";

export const RULE_TRIGGER_DOUBLE_CLICK = GENERATED_PROTOCOL_SENTINELS.RULE_TRIGGER_DOUBLE_CLICK;
export const MAX_ANALOG_RANGE_RULES = GENERATED_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_RULES;
export const MAX_RULE_ACTIONS_PER_SIDE = GENERATED_PROTOCOL_BOUNDS.MAX_RULE_ACTIONS_PER_SIDE;

export const MAX_ANALOG_RANGE_ACTIONS_PER_EDGE =
  GENERATED_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_ACTIONS_PER_EDGE;

export const MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS =
  GENERATED_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS;

export const MAX_RULE_CONDITIONS_PER_ACTION =
  GENERATED_PROTOCOL_BOUNDS.MAX_RULE_CONDITIONS_PER_ACTION;

export const MAX_RULE_EVENT_WINDOW_SEC = GENERATED_PROTOCOL_BOUNDS.MAX_RULE_EVENT_WINDOW_SEC;

export const MIN_HOLD_REPEAT_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MIN_HOLD_REPEAT_INTERVAL_MS;

export const MAX_HOLD_REPEAT_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MAX_HOLD_REPEAT_INTERVAL_MS;

export const DEFAULT_HOLD_REPEAT_INTERVAL_MS =
  GENERATED_PROTOCOL_BOUNDS.DEFAULT_HOLD_REPEAT_INTERVAL_MS;

/**
 * Whether a hold time encodes a repeat trigger.
 *
 * The protocol encodes "hold and repeat" as a *negative* hold time within the repeat interval
 * range, which is why the comparisons are negated rather than absolute.
 */
export function isHoldRepeatTrigger(holdTime?: number | null): holdTime is number {
  return (
    holdTime !== undefined &&
    holdTime !== null &&
    Number.isInteger(holdTime) &&
    holdTime <= -MIN_HOLD_REPEAT_INTERVAL_MS &&
    holdTime >= -MAX_HOLD_REPEAT_INTERVAL_MS
  );
}

export function getHoldRepeatIntervalMs(holdTime?: number | null): number {
  return isHoldRepeatTrigger(holdTime) ? Math.abs(holdTime) : DEFAULT_HOLD_REPEAT_INTERVAL_MS;
}
