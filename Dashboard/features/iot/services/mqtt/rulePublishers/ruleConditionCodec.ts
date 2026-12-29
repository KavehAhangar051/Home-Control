/**
 * @file features/iot/services/mqtt/rulePublishers/ruleConditionCodec.ts
 * @description Guard-condition encoding into rule wire records. Not
 * re-exported from the public barrel.
 */

import type {
  ConditionLogic,
  MacroAnalogOutputOperator,
  RuleGuardCondition,
} from "@/features/iot/services/config/types";
import {
  analogInputDisplayToRawValue,
  clampAdcResolution,
  getAnalogInputDisplayRange,
  normalizeAnalogInputInterpretation,
  percentToAdcValue,
} from "@/features/iot/utils/analogInput";
import {
  clampPwmResolution,
  MAX_ANALOG_OUTPUT_VALUE,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import { isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import { isJsonNumber, isJsonString } from "@/lib/json";
import {
  MAX_RULE_CONDITIONS_PER_ACTION,
  MAX_RULE_EVENT_WINDOW_SEC,
} from "../protocol";
import { GENERATED_PROTOCOL_FLAGS, GENERATED_RULE_CONDITION_OPS } from "../protocol.generated";
import type {
  EncodedRuleCondition,
  EncodedRuleConditionList,
  SegmentWireLookupItem,
} from "./ruleTypes";

const RULE_CONDITION_OP_CODE: Record<MacroAnalogOutputOperator, number> =
  GENERATED_RULE_CONDITION_OPS;

type SegmentWireLookupItem = Pick<
  Segment,
  "pin" | "type" | "adcResolution" | "pwmResolution" | "analogInputSource" | "analogInterpretation"
>;

interface EncodedRuleCondition {
  sourcePin: number;
  opCode: number;
  value: number;
  maxValue: number;
}

interface EncodedRuleConditionList {
  metaByte: number;
  items: EncodedRuleCondition[];
}

const EMPTY_CONDITIONS_AND: EncodedRuleConditionList = {
  metaByte: GENERATED_PROTOCOL_FLAGS.RULE_CONDITION_LOGIC_AND_MASK,
  items: [],
};

const EMPTY_CONDITIONS_OR: EncodedRuleConditionList = {
  metaByte: GENERATED_PROTOCOL_FLAGS.RULE_CONDITION_LOGIC_OR_MASK,
  items: [],
};

export function buildSegmentsByPinMap(
  segments?: readonly SegmentWireLookupItem[],
): Map<string, SegmentWireLookupItem> | undefined {
  if (!segments || segments.length === 0) return undefined;

  const map = new Map<string, SegmentWireLookupItem>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg) continue;
    map.set(seg.pin.trim(), seg);
  }

  return map;
}

function resolveConditionThresholdValue(
  c: RuleGuardCondition,
  v: number,
  matchedSeg: SegmentWireLookupItem | undefined,
): number {
  if (c.parameter === "analog_input" && c.unit === "interpreted") {
    const interpretation = normalizeAnalogInputInterpretation(
      matchedSeg?.analogInterpretation,
      matchedSeg?.analogInputSource ?? "sensor",
      matchedSeg?.adcResolution,
    );

    const displayRange = getAnalogInputDisplayRange(interpretation, matchedSeg?.adcResolution);

    return displayRange.unit === "ADC"
      ? 0
      : analogInputDisplayToRawValue(v, interpretation, matchedSeg?.adcResolution);
  }

  if (c.unit !== "raw") {
    if (c.parameter === "analog_input") {
      return percentToAdcValue(v, clampAdcResolution(matchedSeg?.adcResolution));
    }

    return percentToAnalogDuty(v, clampPwmResolution(matchedSeg?.pwmResolution));
  }

  return Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, v));
}

export function encodeConditionListForWire(
  conditions?: readonly RuleGuardCondition[],
  logic?: ConditionLogic,
  segmentsByPin?: Map<string, SegmentWireLookupItem>,
): EncodedRuleConditionList {
  if (!conditions || conditions.length === 0) {
    return logic === "or" ? EMPTY_CONDITIONS_OR : EMPTY_CONDITIONS_AND;
  }

  const items: EncodedRuleCondition[] = [];
  let acceptedEnabledCount = 0;

  for (
    let i = 0;
    i < conditions.length && acceptedEnabledCount < MAX_RULE_CONDITIONS_PER_ACTION;
    i++
  ) {
    const c = conditions[i];

    if (!c || c.enabled === false) continue;

    const rawSource = c.sourcePin;

    const trimmedPin = isJsonString(rawSource)
      ? rawSource.trim()
      : rawSource !== undefined && rawSource !== null
        ? String(rawSource).trim()
        : "";

    if (trimmedPin.length === 0) continue;

    acceptedEnabledCount += 1;
    const parsedPin = Number.parseInt(trimmedPin, 10);

    if (!isValidManagedPin(parsedPin)) continue;

    if (c.parameter === "digital_input" || c.parameter === "digital_output") {
      items.push({
        sourcePin: parsedPin,
        opCode: c.expectedState ? 0 : 1,
        value: 0,
        maxValue: 0,
      });
      continue;
    }

    if (c.parameter === "input_event") {
      const polarityBit = c.expectedState !== false ? 1 : 0;
      const rawHold = Number(c.eventHoldTime ?? 0);

      const holdSlot =
        rawHold === -1 ? 1 : rawHold === 3 ? 2 : rawHold === 5 ? 3 : rawHold === 10 ? 4 : 0;

      const encodedValue = polarityBit | (holdSlot << 1);

      const windowSec = isJsonNumber(c.windowSec)
        ? Math.min(MAX_RULE_EVENT_WINDOW_SEC, Math.max(1, Math.round(c.windowSec)))
        : 5;

      items.push({
        sourcePin: parsedPin,
        opCode: GENERATED_RULE_CONDITION_OPS.input_event_within,
        value: encodedValue,
        maxValue: windowSec,
      });
      continue;
    }

    const op: MacroAnalogOutputOperator =
      c.operator ?? (c.parameter === "analog_output" ? "is_on" : "gt");

    const opCode = RULE_CONDITION_OP_CODE[op] ?? 2;

    if (op === "is_on" || op === "is_off") {
      items.push({ sourcePin: parsedPin, opCode, value: 0, maxValue: 0 });
      continue;
    }

    const matchedSeg = segmentsByPin?.get(String(parsedPin));
    const preserveInterpretedPrecision = c.parameter === "analog_input" && c.unit === "interpreted";

    const rawValInput = isJsonNumber(c.value)
      ? Math.max(0, preserveInterpretedPrecision ? c.value : Math.round(c.value))
      : 0;

    const rawMaxInput = isJsonNumber(c.maxValue)
      ? Math.max(0, preserveInterpretedPrecision ? c.maxValue : Math.round(c.maxValue))
      : rawValInput;

    const value = resolveConditionThresholdValue(c, rawValInput, matchedSeg);
    const isRange = op === "between" || op === "outside";
    const maxValue = isRange ? resolveConditionThresholdValue(c, rawMaxInput, matchedSeg) : 0;

    items.push({
      sourcePin: parsedPin,
      opCode,
      value: isRange ? Math.min(value, maxValue) : value,
      maxValue: isRange ? Math.max(value, maxValue) : 0,
    });
  }

  const logicBit =
    logic === "or"
      ? GENERATED_PROTOCOL_FLAGS.RULE_CONDITION_LOGIC_OR_MASK
      : GENERATED_PROTOCOL_FLAGS.RULE_CONDITION_LOGIC_AND_MASK;

  return {
    metaByte: (items.length & GENERATED_PROTOCOL_FLAGS.RULE_CONDITION_COUNT_MASK) | logicBit,
    items,
  };
}
