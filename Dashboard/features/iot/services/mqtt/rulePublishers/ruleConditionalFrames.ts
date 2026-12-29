/**
 * @file features/iot/services/mqtt/rulePublishers/ruleConditionalFrames.ts
 * @description Builders and publisher for conditional rule frames and the
 * compact v2 V2_RULE_UPDATE frame.
 */

import { hasExplicitAnalogTargetValue } from "@/features/iot/utils/analogOutput";
import { isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import {
  MAX_RULE_ACTIONS_PER_SIDE,
  MQTT_OPCODES,
  RULE_CONDITIONAL_ACTION_BASE_SIZE,
  RULE_CONDITION_SIZE,
  RULE_EFFECT_TRAILER_SIZE,
} from "../protocol";
import { GENERATED_PROTOCOL_SIZES } from "../protocol.generated";
import {
  dispatchSegmentBinaryCommand,
  writeBinaryEffectTrailer,
  writeInt16LE,
  writeInt32LE,
  writeUint16LE,
} from "../segmentFrameUtils";
import {
  encodeRuleActionTargetValue,
  isFirmwareSupportedRuleAction,
  packRuleActionType,
  RULE_ACTION_TYPE_PERIODIC,
  RULE_PERIODIC_TRAILER_SIZE,
  writeBinaryPeriodicTrailer,
} from "./ruleActionCodec";
import { buildSegmentsByPinMap, encodeConditionListForWire } from "./ruleConditionCodec";
import type {
  EncodedRuleConditionList,
  RuleActionFrameInput,
  SegmentWireLookupItem,
} from "./ruleTypes";

function writeConditionalRuleSide(
  buf: Uint8Array,
  startOffset: number,
  actions: RuleActionFrameInput[],
  conds: EncodedRuleConditionList[],
  len: number,
): number {
  let offset = startOffset;
  buf[offset++] = len;

  for (let i = 0; i < len; i++) {
    const a = actions[i]!;
    const cond = conds[i]!;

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
    buf[offset++] = cond.metaByte;

    const items = cond.items;

    for (let c = 0; c < items.length; c++) {
      const item = items[c]!;
      buf[offset++] = item.sourcePin & 0xff;
      buf[offset++] = item.opCode & 0xff;
      writeUint16LE(buf, offset, item.value);
      offset += 2;
      writeUint16LE(buf, offset, item.maxValue);
      offset += 2;
    }

    if (a.analogMode === "effect") {
      offset = writeBinaryEffectTrailer(buf, offset, a.effectConfig);
    }

    if (a.actionType === RULE_ACTION_TYPE_PERIODIC) {
      offset = writeBinaryPeriodicTrailer(buf, offset, a.periodicIntervalSec, a.delay);
    }
  }

  return offset;
}

/**
 * Builds Opcode `0x12` (`UPDATE_RULE_CONDITIONAL`) binary frame supporting up to
 * 6 actions per side, explicit PWM targetValue, and 0..4 guard conditions per action.
 */
export const buildUpdateRuleConditionalFrame = (
  inputPin: number,
  highActions: RuleActionFrameInput[] = [],
  lowActions: RuleActionFrameInput[] = [],
  segments?: readonly SegmentWireLookupItem[],
): Uint8Array => {
  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  const hiLen = Math.min(highActions.length, MAX_RULE_ACTIONS_PER_SIDE);
  const loLen = Math.min(lowActions.length, MAX_RULE_ACTIONS_PER_SIDE);
  const segmentsByPin = buildSegmentsByPinMap(segments);
  const hiConds: EncodedRuleConditionList[] = [];
  const loConds: EncodedRuleConditionList[] = [];
  let totalBytes = 4 + (hiLen + loLen) * RULE_CONDITIONAL_ACTION_BASE_SIZE;

  for (let i = 0; i < hiLen; i++) {
    const a = highActions[i]!;
    const cond = encodeConditionListForWire(a.conditions, a.conditionLogic, segmentsByPin);
    hiConds[i] = cond;
    totalBytes += cond.items.length * RULE_CONDITION_SIZE;

    if (a.analogMode === "effect") totalBytes += RULE_EFFECT_TRAILER_SIZE;

    if (a.actionType === RULE_ACTION_TYPE_PERIODIC) totalBytes += RULE_PERIODIC_TRAILER_SIZE;
  }

  for (let i = 0; i < loLen; i++) {
    const a = lowActions[i]!;
    const cond = encodeConditionListForWire(a.conditions, a.conditionLogic, segmentsByPin);
    loConds[i] = cond;
    totalBytes += cond.items.length * RULE_CONDITION_SIZE;

    if (a.analogMode === "effect") totalBytes += RULE_EFFECT_TRAILER_SIZE;

    if (a.actionType === RULE_ACTION_TYPE_PERIODIC) totalBytes += RULE_PERIODIC_TRAILER_SIZE;
  }

  const buf = new Uint8Array(totalBytes);
  buf[0] = MQTT_OPCODES.UPDATE_RULE_CONDITIONAL;
  buf[1] = inputPin & 0xff;

  const offset = writeConditionalRuleSide(buf, 2, highActions, hiConds, hiLen);
  writeConditionalRuleSide(buf, offset, lowActions, loConds, loLen);

  return buf;
};

function writeRuleSideV2(
  buf: Uint8Array,
  startOffset: number,
  actions: RuleActionFrameInput[],
  conds: EncodedRuleConditionList[],
  len: number,
): number {
  let offset = startOffset;
  buf[offset++] = len;

  for (let i = 0; i < len; i++) {
    const a = actions[i]!;
    const cond = conds[i]!;
    const isExplicitSet =
      (a.analogMode === undefined || a.analogMode === "set") &&
      hasExplicitAnalogTargetValue(a.targetValue);
    const clampedTargetValue = encodeRuleActionTargetValue(a);
    const pinNum = a.targetPin ? Number(a.targetPin) : -1;
    const actionState = isExplicitSet ? clampedTargetValue > 0 : a.actionOn;
    const packed = packRuleActionType(a);
    const actionType = packed & 0x03;
    const analogMode = (packed >>> 2) & 0x03;
    const stepUnit = (packed >>> 4) & 0x01;
    const powerToggle = (packed >>> 5) & 0x01;
    const actionFlags =
      (actionState ? 0x01 : 0) |
      (actionType << 1) |
      (analogMode << 3) |
      (stepUnit << 5) |
      (powerToggle << 6);
    const delayByte =
      a.actionType === RULE_ACTION_TYPE_PERIODIC
        ? 0
        : Math.min(60, Math.max(0, Math.round(a.delay || 0)));

    buf[offset++] = (pinNum | 0) & 0xff;
    writeInt16LE(buf, offset, Math.max(-32768, Math.min(32767, Math.round(a.reqHold ?? 0))));
    offset += 2;
    buf[offset++] = actionFlags;
    buf[offset++] = delayByte;
    writeInt16LE(buf, offset, clampedTargetValue);
    offset += 2;
    buf[offset++] = cond.metaByte;

    for (let c = 0; c < cond.items.length; c++) {
      const item = cond.items[c]!;
      buf[offset++] = item.sourcePin & 0xff;
      buf[offset++] = item.opCode & 0xff;
      writeUint16LE(buf, offset, item.value);
      offset += 2;
      writeUint16LE(buf, offset, item.maxValue);
      offset += 2;
    }

    if (a.analogMode === "effect") {
      offset = writeBinaryEffectTrailer(buf, offset, a.effectConfig);
    }

    if (a.actionType === RULE_ACTION_TYPE_PERIODIC) {
      offset = writeBinaryPeriodicTrailer(buf, offset, a.periodicIntervalSec, a.delay);
    }
  }

  return offset;
}

/**
 * Builds Achaemenid Wire v2 Opcode `0x8C` (`V2_RULE_UPDATE`) compact frame (8B base action).
 */
export const buildUpdateRuleV2Frame = (
  inputPin: number,
  highActions: RuleActionFrameInput[] = [],
  lowActions: RuleActionFrameInput[] = [],
  segments?: readonly SegmentWireLookupItem[],
): Uint8Array => {
  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  const hiLen = Math.min(highActions.length, MAX_RULE_ACTIONS_PER_SIDE);
  const loLen = Math.min(lowActions.length, MAX_RULE_ACTIONS_PER_SIDE);
  const segmentsByPin = buildSegmentsByPinMap(segments);
  const hiConds: EncodedRuleConditionList[] = [];
  const loConds: EncodedRuleConditionList[] = [];
  let totalBytes = 4 + (hiLen + loLen) * GENERATED_PROTOCOL_SIZES.V2_RULE_ACTION_BASE_SIZE;

  for (let i = 0; i < hiLen; i++) {
    const a = highActions[i]!;
    const cond = encodeConditionListForWire(a.conditions, a.conditionLogic, segmentsByPin);
    hiConds[i] = cond;
    totalBytes += cond.items.length * RULE_CONDITION_SIZE;
    if (a.analogMode === "effect") totalBytes += RULE_EFFECT_TRAILER_SIZE;
    if (a.actionType === RULE_ACTION_TYPE_PERIODIC) totalBytes += RULE_PERIODIC_TRAILER_SIZE;
  }

  for (let i = 0; i < loLen; i++) {
    const a = lowActions[i]!;
    const cond = encodeConditionListForWire(a.conditions, a.conditionLogic, segmentsByPin);
    loConds[i] = cond;
    totalBytes += cond.items.length * RULE_CONDITION_SIZE;
    if (a.analogMode === "effect") totalBytes += RULE_EFFECT_TRAILER_SIZE;
    if (a.actionType === RULE_ACTION_TYPE_PERIODIC) totalBytes += RULE_PERIODIC_TRAILER_SIZE;
  }

  const buf = new Uint8Array(totalBytes);
  buf[0] = MQTT_OPCODES.V2_RULE_UPDATE;
  buf[1] = inputPin & 0xff;
  const offset = writeRuleSideV2(buf, 2, highActions, hiConds, hiLen);
  writeRuleSideV2(buf, offset, lowActions, loConds, loLen);

  return buf;
};

export const publishUpdateRuleCommand = (
  inputPin: number,
  highActions: RuleActionFrameInput[] = [],
  lowActions: RuleActionFrameInput[] = [],
  segments?: readonly SegmentWireLookupItem[],
): boolean => {
  const fwHighActions = highActions.filter(isFirmwareSupportedRuleAction);
  const fwLowActions = lowActions.filter(isFirmwareSupportedRuleAction);
  const buf = buildUpdateRuleV2Frame(inputPin, fwHighActions, fwLowActions, segments);

  return dispatchSegmentBinaryCommand(
    buf,
    `Published v2_rule_update(0x8C): input_pin=${inputPin} size=${buf.length}b`,
  );
};
