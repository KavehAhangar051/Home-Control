/**
 * @file features/iot/services/mqtt/rulePublishers/ruleAnalogRangeV3Frame.ts
 * @description Builder and publisher for Opcode 0x14
 * UPDATE_ANALOG_RANGE_RULES_V3 frames with ordered enter/exit actions.
 */

import { getAnalogRangeActions } from "@/features/iot/utils/analogRangeActions";
import { MAX_ANALOG_OUTPUT_VALUE } from "@/features/iot/utils/analogOutput";
import { isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import { isJsonNumber } from "@/lib/json";
import type { AnalogRangeProportionalAction, AnalogRangeRule } from "../../ports";
import {
  ANALOG_RANGE_ACTION_SIZE,
  ANALOG_RANGE_FLAG_HAS_PROPORTIONAL,
  ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT,
  ANALOG_RANGE_HEADER_SIZE,
  ANALOG_RANGE_PROPORTIONAL_ACTION_SIZE,
  ANALOG_RANGE_V3_RECORD_HEADER_SIZE,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  MAX_ANALOG_RANGE_RULES,
  MQTT_OPCODES,
  RULE_CONDITION_SIZE,
  RULE_EFFECT_TRAILER_SIZE,
} from "../protocol";
import { dispatchSegmentBinaryCommand, writeUint16LE } from "../segmentFrameUtils";
import {
  isFirmwareSupportedRuleAction,
  RULE_ACTION_TYPE_PERIODIC,
  RULE_PERIODIC_TRAILER_SIZE,
} from "./ruleActionCodec";
import {
  type AnalogRangeV3ActionLike,
  writeAnalogRangeV3Action,
} from "./ruleAnalogRangeFrames";
import { buildSegmentsByPinMap, encodeConditionListForWire } from "./ruleConditionCodec";
import type { EncodedRuleConditionList, SegmentWireLookupItem } from "./ruleTypes";

/**
 * Opcode 0x14 carries independent ordered enter/exit action batches per ADC range.
 */
export const encodeUpdateAnalogRangeRulesV3Frame = (
  inputPin: number,
  ranges: readonly AnalogRangeRule[] = [],
  segments?: readonly SegmentWireLookupItem[],
): Uint8Array => {
  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  let segmentsByPin: Map<string, SegmentWireLookupItem> | undefined;

  const activeRanges: Array<{
    range: AnalogRangeRule;
    enterActions: readonly AnalogRangeV3ActionLike[];
    enterLen: number;
    exitActions: readonly AnalogRangeV3ActionLike[];
    exitLen: number;
    proportionalActions: readonly AnalogRangeProportionalAction[];
    propLen: number;
    conditions: EncodedRuleConditionList;
  }> = [];

  let totalSize = ANALOG_RANGE_HEADER_SIZE;

  for (let i = 0; i < ranges.length && activeRanges.length < MAX_ANALOG_RANGE_RULES; i++) {
    const range = ranges[i];

    if (!range || range.enabled === false) continue;

    if (range.conditions && range.conditions.length > 0 && segmentsByPin === undefined) {
      segmentsByPin = buildSegmentsByPinMap(segments);
    }

    const enterActions = getAnalogRangeActions(range, "enter").filter(
      isFirmwareSupportedRuleAction,
    );
    const exitActions = getAnalogRangeActions(range, "exit").filter(isFirmwareSupportedRuleAction);
    const proportionalActions = range.proportionalActions ?? [];
    const enterLen = Math.min(enterActions.length, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE);
    const exitLen = Math.min(exitActions.length, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE);
    const propLen = Math.min(proportionalActions.length, MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS);

    const conditions = encodeConditionListForWire(
      range.conditions,
      range.conditionLogic,
      segmentsByPin,
    );

    totalSize +=
      ANALOG_RANGE_V3_RECORD_HEADER_SIZE +
      conditions.items.length * RULE_CONDITION_SIZE +
      (enterLen + exitLen) * ANALOG_RANGE_ACTION_SIZE;

    if (propLen > 0) {
      totalSize += 1 + propLen * ANALOG_RANGE_PROPORTIONAL_ACTION_SIZE;
    }

    for (let j = 0; j < enterLen; j++) {
      if (enterActions[j]!.analogMode === "effect") totalSize += RULE_EFFECT_TRAILER_SIZE;

      if (enterActions[j]!.actionType === RULE_ACTION_TYPE_PERIODIC) {
        totalSize += RULE_PERIODIC_TRAILER_SIZE;
      }
    }

    for (let j = 0; j < exitLen; j++) {
      if (exitActions[j]!.analogMode === "effect") totalSize += RULE_EFFECT_TRAILER_SIZE;

      if (exitActions[j]!.actionType === RULE_ACTION_TYPE_PERIODIC) {
        totalSize += RULE_PERIODIC_TRAILER_SIZE;
      }
    }

    activeRanges.push({
      range,
      enterActions,
      enterLen,
      exitActions,
      exitLen,
      proportionalActions,
      propLen,
      conditions,
    });
  }

  const buffer = new Uint8Array(totalSize);
  buffer[0] = MQTT_OPCODES.UPDATE_ANALOG_RANGE_RULES_V3;
  buffer[1] = inputPin & 0xff;
  buffer[2] = activeRanges.length & 0xff;
  let offset: number = ANALOG_RANGE_HEADER_SIZE;

  for (let i = 0; i < activeRanges.length; i++) {
    const entry = activeRanges[i]!;
    const range = entry.range;
    const loBound = Math.min(range.minValue, range.maxValue);
    const hiBound = Math.max(range.minValue, range.maxValue);

    const minValue = Math.max(0, Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(loBound)));
    const maxValue = Math.max(0, Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(hiBound)));
    const hysteresis = Math.max(0, Math.min(2047, Math.round(range.hysteresis ?? 0)));

    writeUint16LE(buffer, offset, minValue);
    writeUint16LE(buffer, offset + 2, maxValue);
    writeUint16LE(buffer, offset + 4, hysteresis);
    buffer[offset + 6] =
      (range.enabled === false ? 0 : 1) |
      (entry.propLen > 0 ? ANALOG_RANGE_FLAG_HAS_PROPORTIONAL : 0) |
      (range.triggerOnBoot === true ? ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT : 0);
    buffer[offset + 7] = entry.enterLen;
    buffer[offset + 8] = entry.exitLen;
    buffer[offset + 9] = entry.conditions.metaByte;
    offset += ANALOG_RANGE_V3_RECORD_HEADER_SIZE;

    const condItems = entry.conditions.items;

    for (let c = 0; c < condItems.length; c++) {
      const condition = condItems[c]!;
      buffer[offset++] = condition.sourcePin & 0xff;
      buffer[offset++] = condition.opCode & 0xff;
      writeUint16LE(buffer, offset, condition.value);
      offset += 2;
      writeUint16LE(buffer, offset, condition.maxValue);
      offset += 2;
    }

    for (let j = 0; j < entry.enterLen; j++) {
      offset = writeAnalogRangeV3Action(buffer, offset, entry.enterActions[j]!);
    }

    for (let j = 0; j < entry.exitLen; j++) {
      offset = writeAnalogRangeV3Action(buffer, offset, entry.exitActions[j]!);
    }

    if (entry.propLen > 0) {
      buffer[offset++] = entry.propLen;

      for (let j = 0; j < entry.propLen; j++) {
        const prop = entry.proportionalActions[j]!;

        const parsedPin = isJsonNumber(prop.targetPin)
          ? prop.targetPin
          : Number.parseInt(String(prop.targetPin).trim(), 10);

        const targetPin = Number.isInteger(parsedPin) ? parsedPin : -1;
        const isRaw = prop.unit === "raw";
        const maxBound = isRaw ? MAX_ANALOG_OUTPUT_VALUE : 100;
        const outMin = Math.min(maxBound, Math.max(0, Math.round(prop.outMin ?? 0)));
        const outMax = Math.min(maxBound, Math.max(0, Math.round(prop.outMax ?? maxBound)));

        buffer[offset++] = targetPin & 0xff;
        buffer[offset++] = isRaw ? 1 : 0;
        writeUint16LE(buffer, offset, outMin);
        offset += 2;
        writeUint16LE(buffer, offset, outMax);
        offset += 2;
      }
    }
  }

  return buffer;
};

export const publishUpdateAnalogRangeRulesCommand = (
  inputPin: number,
  ranges: readonly AnalogRangeRule[] = [],
  segments?: readonly SegmentWireLookupItem[],
): boolean => {
  const buffer = encodeUpdateAnalogRangeRulesV3Frame(inputPin, ranges, segments);

  return dispatchSegmentBinaryCommand(
    buffer,
    `Published update_analog_range_rules_v3(0x14): input_pin=${inputPin} count=${buffer[2]} size=${buffer.length}b`,
  );
};
