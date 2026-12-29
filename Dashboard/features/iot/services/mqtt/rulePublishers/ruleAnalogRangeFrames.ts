/**
 * @file features/iot/services/mqtt/rulePublishers/ruleAnalogRangeFrames.ts
 * @description Legacy analog-range rule frame builders and the shared V3
 * per-action encoder helper.
 */

import {
  MAX_ANALOG_OUTPUT_VALUE,
  hasExplicitAnalogTargetValue,
} from "@/features/iot/utils/analogOutput";
import { isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import type { RuleEffectConfig } from "@/features/iot/utils/outputDevice";
import { isJsonNumber } from "@/lib/json";
import type { AnalogRangeRule } from "../../ports";
import {
  ANALOG_RANGE_ACTION_SIZE,
  ANALOG_RANGE_HEADER_SIZE,
  ANALOG_RANGE_RECORD_SIZE,
  MAX_ANALOG_RANGE_RULES,
  MQTT_OPCODES,
  RULE_TARGET_VALUE_BOOLEAN,
} from "../protocol";
import {
  writeBinaryEffectTrailer,
  writeInt16LE,
  writeUint16LE,
} from "../segmentFrameUtils";
import {
  encodeRangeActionTargetValue,
  RULE_ACTION_TYPE_PERIODIC,
  RULE_PERIODIC_TRAILER_SIZE,
  writeBinaryPeriodicTrailer,
} from "./ruleActionCodec";

/**
 * Encodes Opcode `0x0E` (`UPDATE_ANALOG_RANGE_RULES`) Little-Endian binary frame:
 * Header: `[0x0E][inputPin:u8][rangeCount:u8]` + `rangeCount * 12` bytes.
 * Passing zero enabled ranges yields a 3-byte clear-all frame `[0x0E, inputPin, 0x00]`.
 */
export const encodeUpdateAnalogRangeRulesFrame = (
  inputPin: number,
  ranges: readonly AnalogRangeRule[] = [],
): Uint8Array => {
  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  const activeRanges: AnalogRangeRule[] = [];

  for (let i = 0; i < ranges.length && activeRanges.length < MAX_ANALOG_RANGE_RULES; i++) {
    const range = ranges[i];
    if (range && range.enabled !== false) {
      activeRanges.push(range);
    }
  }

  const buf = new Uint8Array(
    ANALOG_RANGE_HEADER_SIZE + activeRanges.length * ANALOG_RANGE_RECORD_SIZE,
  );

  buf[0] = MQTT_OPCODES.UPDATE_ANALOG_RANGE_RULES;
  buf[1] = inputPin & 0xff;
  buf[2] = activeRanges.length & 0xff;

  let offset = ANALOG_RANGE_HEADER_SIZE;

  for (let i = 0; i < activeRanges.length; i++) {
    const r = activeRanges[i]!;
    const loBound = Math.min(r.minValue, r.maxValue);
    const hiBound = Math.max(r.minValue, r.maxValue);

    const minVal = Math.max(0, Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(loBound)));
    const maxVal = Math.max(0, Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(hiBound)));
    const hysteresis = Math.max(0, Math.min(2047, Math.round(r.hysteresis ?? 0)));

    const parsedTargetPin = isJsonNumber(r.targetPin)
      ? r.targetPin
      : Number.parseInt(String(r.targetPin).trim(), 10);

    const targetPin = Number.isInteger(parsedTargetPin) ? parsedTargetPin : -1;
    const hasAnalogTarget = hasExplicitAnalogTargetValue(r.targetValue);

    const targetValue = hasAnalogTarget
      ? Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(r.targetValue!)))
      : RULE_TARGET_VALUE_BOOLEAN;

    const actionState = hasAnalogTarget ? targetValue > 0 : Boolean(r.actionState);
    const actionType = (r.actionType ?? 0) & 0x03;
    const triggerMode = r.triggerMode === 1 || r.triggerMode === "exit" ? 1 : 0;
    const flags = (actionState ? 0x01 : 0x00) | (actionType << 1) | (triggerMode << 3);

    writeUint16LE(buf, offset, minVal);
    writeUint16LE(buf, offset + 2, maxVal);
    writeUint16LE(buf, offset + 4, hysteresis);
    buf[offset + 6] = targetPin & 0xff;
    buf[offset + 7] = flags;
    buf[offset + 8] = Math.min(60, Math.max(0, Math.round(r.delay ?? 0)));
    writeInt16LE(buf, offset + 9, targetValue);
    buf[offset + 11] = 0;
    offset += ANALOG_RANGE_RECORD_SIZE;
  }

  return buf;
};

/** @alias */
export const buildUpdateAnalogRangeRulesFrame = encodeUpdateAnalogRangeRulesFrame;

export type AnalogRangeV3ActionLike = {
  targetPin: string | number;
  actionState?: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionType?: number;
  delay?: number;
  periodicIntervalSec?: number;
};

export function writeAnalogRangeV3Action(
  buffer: Uint8Array,
  startOffset: number,
  action: AnalogRangeV3ActionLike,
): number {
  let offset = startOffset;

  const parsedPin = isJsonNumber(action.targetPin)
    ? action.targetPin
    : Number.parseInt(String(action.targetPin).trim(), 10);

  const targetPin = Number.isInteger(parsedPin) ? parsedPin : -1;
  const targetValue = encodeRangeActionTargetValue(action);

  const isExplicitSet =
    (action.analogMode === undefined || action.analogMode === "set") && targetValue >= 0;

  const actionState = isExplicitSet ? targetValue > 0 : Boolean(action.actionState);
  const actionType = Math.min(
    RULE_ACTION_TYPE_PERIODIC,
    Math.max(0, Math.round(action.actionType ?? 0)),
  );

  const analogMode =
    action.analogMode === "step"
      ? 1
      : action.analogMode === "power"
        ? 2
        : action.analogMode === "effect"
          ? 3
          : 0;

  const stepUnit = action.stepUnit === "raw" ? 1 : 0;
  const powerToggle = action.powerToggle === true ? 1 : 0;
  const delay =
    actionType === RULE_ACTION_TYPE_PERIODIC
      ? 0
      : Math.min(60, Math.max(0, Math.round(action.delay ?? 0)));

  const flags =
    (actionState ? 0x01 : 0x00) |
    (actionType << 1) |
    (analogMode << 3) |
    (stepUnit << 5) |
    (powerToggle << 6);

  buffer[offset] = targetPin & 0xff;
  buffer[offset + 1] = flags;
  buffer[offset + 2] = delay;
  writeInt16LE(buffer, offset + 3, targetValue);
  offset += ANALOG_RANGE_ACTION_SIZE;

  if (action.analogMode === "effect") {
    offset = writeBinaryEffectTrailer(buffer, offset, action.effectConfig);
  }

  if (actionType === RULE_ACTION_TYPE_PERIODIC) {
    offset = writeBinaryPeriodicTrailer(buffer, offset, action.periodicIntervalSec, action.delay);
  }

  return offset;
}
