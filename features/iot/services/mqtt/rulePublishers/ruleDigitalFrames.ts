/**
 * @file features/iot/services/mqtt/rulePublishers/ruleDigitalFrames.ts
 * @description Builders for legacy digital rule update frames.
 */

import { hasExplicitAnalogTargetValue } from "@/features/iot/utils/analogOutput";
import { isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import {
  MAX_RULE_ACTIONS_PER_SIDE,
  MQTT_OPCODES,
  RULE_ACTION_SIZE,
  RULE_ANALOG_ACTION_SIZE,
  RULE_EFFECT_TRAILER_SIZE,
} from "../protocol";
import {
  writeBinaryEffectTrailer,
  writeInt16LE,
  writeInt32LE,
} from "../segmentFrameUtils";
import {
  encodeRuleActionTargetValue,
  encodeRangeActionTargetValue,
  packRuleActionType,
  RULE_ACTION_TYPE_PERIODIC,
  RULE_PERIODIC_TRAILER_SIZE,
  writeBinaryPeriodicTrailer,
} from "./ruleActionCodec";
import type { RuleActionFrameInput } from "./ruleTypes";

function writeRuleActionChunk(
  buf: Uint8Array,
  startOffset: number,
  actions: RuleActionFrameInput[],
): number {
  let offset = startOffset;
  const len = actions.length;
  buf[offset++] = len;

  for (let i = 0; i < len; i++) {
    const a = actions[i]!;
    const pinNum = a.targetPin ? Number(a.targetPin) : -1;
    buf[offset++] = (pinNum | 0) & 0xff;
    writeInt32LE(buf, offset, a.reqHold ?? 0);
    offset += 4;
    buf[offset++] = a.actionOn ? 1 : 0;
    buf[offset++] = a.actionType || 0;
    writeInt32LE(buf, offset, a.delay || 0);
    offset += 4;
  }

  return offset;
}

function writeRuleAnalogActionChunk(
  buf: Uint8Array,
  startOffset: number,
  actions: RuleActionFrameInput[],
  len: number,
): number {
  let offset = startOffset;
  buf[offset++] = len;

  for (let i = 0; i < len; i++) {
    const a = actions[i]!;

    const isExplicitSet =
      (a.analogMode === undefined || a.analogMode === "set") &&
      hasExplicitAnalogTargetValue(a.targetValue);

    const clampedTargetValue = encodeRuleActionTargetValue(a);
    const pinNum = a.targetPin ? Number(a.targetPin) : -1;

    buf[offset++] = (pinNum | 0) & 0xff;
    writeInt32LE(buf, offset, a.reqHold ?? 0);
    offset += 4;
    buf[offset++] = isExplicitSet ? (clampedTargetValue > 0 ? 1 : 0) : a.actionOn ? 1 : 0;
    buf[offset++] = packRuleActionType(a);
    writeInt32LE(buf, offset, a.actionType === RULE_ACTION_TYPE_PERIODIC ? 0 : a.delay || 0);
    offset += 4;
    writeInt16LE(buf, offset, clampedTargetValue);
    offset += 2;

    if (a.analogMode === "effect") {
      offset = writeBinaryEffectTrailer(buf, offset, a.effectConfig);
    }

    if (a.actionType === RULE_ACTION_TYPE_PERIODIC) {
      offset = writeBinaryPeriodicTrailer(buf, offset, a.periodicIntervalSec, a.delay);
    }
  }

  return offset;
}

export const buildUpdateRuleFrame = (
  inputPin: number,
  highActions: RuleActionFrameInput[] = [],
  lowActions: RuleActionFrameInput[] = [],
): Uint8Array => {
  const highLen = highActions.length;
  const lowLen = lowActions.length;

  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  const bufSize = 4 + (highLen + lowLen) * RULE_ACTION_SIZE;
  const buf = new Uint8Array(bufSize);

  buf[0] = MQTT_OPCODES.UPDATE_RULE;
  buf[1] = inputPin;

  const offset = writeRuleActionChunk(buf, 2, highActions);
  writeRuleActionChunk(buf, offset, lowActions);

  return buf;
};

/**
 * Builds Opcode `0x0B` (`UPDATE_RULE_ANALOG`) binary frame with 13-byte actions carrying
 * `int16 LE targetValue` (`-1` for boolean ON/OFF, `0..4095` for explicit PWM duty).
 */
export const buildUpdateRuleAnalogFrame = (
  inputPin: number,
  highActions: RuleActionFrameInput[] = [],
  lowActions: RuleActionFrameInput[] = [],
): Uint8Array => {
  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  const hiLen = Math.min(highActions.length, MAX_RULE_ACTIONS_PER_SIDE);
  const loLen = Math.min(lowActions.length, MAX_RULE_ACTIONS_PER_SIDE);
  let bufSize = 4 + (hiLen + loLen) * RULE_ANALOG_ACTION_SIZE;

  for (let i = 0; i < hiLen; i++) {
    if (highActions[i]!.analogMode === "effect") bufSize += RULE_EFFECT_TRAILER_SIZE;

    if (highActions[i]!.actionType === RULE_ACTION_TYPE_PERIODIC) {
      bufSize += RULE_PERIODIC_TRAILER_SIZE;
    }
  }

  for (let i = 0; i < loLen; i++) {
    if (lowActions[i]!.analogMode === "effect") bufSize += RULE_EFFECT_TRAILER_SIZE;

    if (lowActions[i]!.actionType === RULE_ACTION_TYPE_PERIODIC) {
      bufSize += RULE_PERIODIC_TRAILER_SIZE;
    }
  }

  const buf = new Uint8Array(bufSize);

  buf[0] = MQTT_OPCODES.UPDATE_RULE_ANALOG;
  buf[1] = inputPin;

  const offset = writeRuleAnalogActionChunk(buf, 2, highActions, hiLen);
  writeRuleAnalogActionChunk(buf, offset, lowActions, loLen);

  return buf;
};
