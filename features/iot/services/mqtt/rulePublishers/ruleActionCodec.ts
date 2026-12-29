/**
 * @file features/iot/services/mqtt/rulePublishers/ruleActionCodec.ts
 * @description Shared rule action packing, target-value encoding and periodic
 * trailer helpers. Not re-exported from the public barrel.
 */

import {
  MAX_ANALOG_OUTPUT_VALUE,
  hasExplicitAnalogTargetValue,
} from "@/features/iot/utils/analogOutput";
import { RULE_TARGET_VALUE_BOOLEAN } from "../protocol";
import {
  GENERATED_RULE_ACTION_TYPES,
  GENERATED_RULE_ANALOG_MODES,
  GENERATED_RULE_ANALOG_STEP_UNITS,
} from "../protocol.generated";
import { writeUint16LE } from "../segmentFrameUtils";
import type { RuleActionFrameInput } from "./ruleTypes";

export const RULE_ACTION_TYPE_PERIODIC = 3;
export const RULE_PERIODIC_TRAILER_SIZE = 4;
const MAX_RULE_PERIODIC_SEC = 3600;

export function writeBinaryPeriodicTrailer(
  buf: Uint8Array,
  offset: number,
  rawIntervalSec?: number,
  rawDurationSec?: number,
): number {
  const intervalSec = Number.isFinite(rawIntervalSec)
    ? Math.min(MAX_RULE_PERIODIC_SEC, Math.max(1, Math.round(rawIntervalSec!)))
    : 1;
  const durationSec = Number.isFinite(rawDurationSec)
    ? Math.min(MAX_RULE_PERIODIC_SEC, Math.max(intervalSec, Math.round(rawDurationSec!)))
    : Math.max(intervalSec, 10);

  writeUint16LE(buf, offset, intervalSec);
  writeUint16LE(buf, offset + 2, durationSec);

  return offset + RULE_PERIODIC_TRAILER_SIZE;
}

export function isFirmwareSupportedRuleAction(action: {
  actionKind?: "segment" | "http" | "notify";
  actionType?: number;
  analogMode?: "set" | "step" | "power" | "effect";
  powerToggle?: boolean;
}): boolean {
  if (action.actionKind === "notify" || action.actionKind === "http") return false;

  if (
    action.powerToggle === true &&
    action.analogMode !== "power" &&
    action.actionType !== RULE_ACTION_TYPE_PERIODIC
  ) {
    return false;
  }

  return true;
}

export function packRuleActionType(action: RuleActionFrameInput): number {
  const timing = Math.min(
    RULE_ACTION_TYPE_PERIODIC,
    Math.max(GENERATED_RULE_ACTION_TYPES.immediate, Math.round(action.actionType ?? 0)),
  );

  const mode =
    action.analogMode === "step"
      ? GENERATED_RULE_ANALOG_MODES.step
      : action.analogMode === "power"
        ? GENERATED_RULE_ANALOG_MODES.power
        : action.analogMode === "effect"
          ? GENERATED_RULE_ANALOG_MODES.effect
          : GENERATED_RULE_ANALOG_MODES.set;

  const stepUnit =
    action.stepUnit === "raw"
      ? GENERATED_RULE_ANALOG_STEP_UNITS.raw
      : GENERATED_RULE_ANALOG_STEP_UNITS.percent;

  const powerToggle = action.powerToggle === true ? 1 : 0;

  return timing | (mode << 2) | (stepUnit << 4) | (powerToggle << 5);
}

export function encodeRuleActionTargetValue(action: RuleActionFrameInput): number {
  if (action.analogMode === "step") {
    const bound = action.stepUnit === "raw" ? MAX_ANALOG_OUTPUT_VALUE : 100;
    const delta = Number.isFinite(action.stepDelta) ? Math.round(action.stepDelta!) : 0;

    return Math.min(bound, Math.max(-bound, delta));
  }

  if (action.analogMode === "power" || action.analogMode === "effect") {
    return RULE_TARGET_VALUE_BOOLEAN;
  }

  if (hasExplicitAnalogTargetValue(action.targetValue)) {
    return Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(action.targetValue)));
  }

  return RULE_TARGET_VALUE_BOOLEAN;
}

export function encodeRangeActionTargetValue(action: {
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
}): number {
  if (action.analogMode === "step") {
    const bound = action.stepUnit === "raw" ? MAX_ANALOG_OUTPUT_VALUE : 100;
    const delta = Number.isFinite(action.stepDelta) ? Math.round(action.stepDelta!) : 0;

    return Math.min(bound, Math.max(-bound, delta));
  }

  if (action.analogMode === "power" || action.analogMode === "effect") {
    return RULE_TARGET_VALUE_BOOLEAN;
  }

  if (hasExplicitAnalogTargetValue(action.targetValue)) {
    return Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(action.targetValue)));
  }

  return RULE_TARGET_VALUE_BOOLEAN;
}
