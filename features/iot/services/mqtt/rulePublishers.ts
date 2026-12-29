import type { Segment } from "@/features/iot/hooks/store/types";
import { isJsonNumber, isJsonString } from "@/lib/json";
import type { AnalogRangeProportionalAction, AnalogRangeRule } from "../ports";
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
  hasExplicitAnalogTargetValue,
  MAX_ANALOG_OUTPUT_VALUE,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import { isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import { getAnalogRangeActions } from "@/features/iot/utils/analogRangeActions";
import {
  type LightingEffectEndBehavior,
  normalizeRuleEffectConfig,
  type RuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import {
  ANALOG_RANGE_ACTION_SIZE,
  ANALOG_RANGE_FLAG_HAS_PROPORTIONAL,
  ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT,
  ANALOG_RANGE_HEADER_SIZE,
  ANALOG_RANGE_PROPORTIONAL_ACTION_SIZE,
  ANALOG_RANGE_RECORD_SIZE,
  ANALOG_RANGE_V3_RECORD_HEADER_SIZE,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  MAX_ANALOG_RANGE_RULES,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
  MAX_RULE_EVENT_WINDOW_SEC,
  MQTT_OPCODES,
  RULE_ACTION_SIZE,
  RULE_ANALOG_ACTION_SIZE,
  RULE_CONDITION_SIZE,
  RULE_CONDITIONAL_ACTION_BASE_SIZE,
  RULE_EFFECT_TRAILER_SIZE,
  RULE_TARGET_VALUE_BOOLEAN,
} from "./protocol";
import {
  GENERATED_LIGHTING_EFFECT_END_BEHAVIORS,
  GENERATED_LIGHTING_EFFECT_TYPES,
  GENERATED_PROTOCOL_BOUNDS,
  GENERATED_PROTOCOL_FLAGS,
  GENERATED_PROTOCOL_SIZES,
  GENERATED_RULE_ACTION_TYPES,
  GENERATED_RULE_ANALOG_MODES,
  GENERATED_RULE_ANALOG_STEP_UNITS,
  GENERATED_RULE_CONDITION_OPS,
} from "./protocol.generated";
import {
  dispatchSegmentBinaryCommand,
  writeBinaryEffectTrailer,
  writeInt16LE,
  writeInt32LE,
  writeUint16LE,
} from "./segmentFrameUtils";

export interface RuleActionFrameInput {
  reqHold: number;
  targetPin: string;
  actionOn: boolean;
  actionType?: number;
  delay?: number;
  periodicIntervalSec?: number;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionKind?: "segment" | "http" | "notify";
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

const RULE_ACTION_TYPE_PERIODIC = 3;
const RULE_PERIODIC_TRAILER_SIZE = 4;
const MAX_RULE_PERIODIC_SEC = 3600;

function writeBinaryPeriodicTrailer(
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

function isFirmwareSupportedRuleAction(action: {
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

function packRuleActionType(action: RuleActionFrameInput): number {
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

function encodeRuleActionTargetValue(action: RuleActionFrameInput): number {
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

function encodeRangeActionTargetValue(action: {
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

function buildSegmentsByPinMap(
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

function encodeConditionListForWire(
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

function hasEnabledGuardConditions(conditions?: readonly RuleGuardCondition[]): boolean {
  if (!conditions) return false;

  for (let i = 0; i < conditions.length; i++) {
    const c = conditions[i];

    if (c && c.enabled !== false && String(c.sourcePin ?? "").trim().length > 0) {
      return true;
    }
  }

  return false;
}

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

type AnalogRangeV3ActionLike = {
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

function writeAnalogRangeV3Action(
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

function resolveEndBehaviorCode(mode: LightingEffectEndBehavior): number {
  return mode === "off"
    ? GENERATED_LIGHTING_EFFECT_END_BEHAVIORS.off
    : mode === "on"
      ? GENERATED_LIGHTING_EFFECT_END_BEHAVIORS.on
      : GENERATED_LIGHTING_EFFECT_END_BEHAVIORS.restore;
}

/** Builds Opcode `0x15` start frame for ESP32-autonomous lighting effects. */
const buildStartLightingEffectFrame = (params: {
  pins: readonly number[];
  effect: RuleEffectConfig;
  durationSec?: number;
}): Uint8Array => {
  const validPins: number[] = [];

  for (
    let i = 0;
    i < params.pins.length && validPins.length < GENERATED_PROTOCOL_BOUNDS.MAX_LIGHTING_EFFECT_PINS;
    i++
  ) {
    const pin = params.pins[i];
    if (pin !== undefined && isValidManagedPin(pin)) validPins.push(pin);
  }

  if (validPins.length === 0) {
    throw new RangeError("At least one valid managed pin is required for lighting effect");
  }

  const fx = normalizeRuleEffectConfig(params.effect, params.effect.effectType === "fade");

  const durationSec = Math.min(
    GENERATED_PROTOCOL_BOUNDS.MAX_EFFECT_DURATION_SEC,
    Math.max(0, Math.round(params.durationSec ?? 0)),
  );

  const startHeaderSize = GENERATED_PROTOCOL_SIZES.LIGHTING_EFFECT_START_HEADER_SIZE;
  const buf = new Uint8Array(startHeaderSize + validPins.length);
  buf[0] = MQTT_OPCODES.LIGHTING_EFFECT;
  buf[1] = GENERATED_PROTOCOL_FLAGS.LIGHTING_EFFECT_CMD_START;
  buf[2] =
    fx.effectType === "fade"
      ? GENERATED_LIGHTING_EFFECT_TYPES.fade
      : GENERATED_LIGHTING_EFFECT_TYPES.blink;
  writeUint16LE(buf, 3, fx.intervalMs);
  buf[5] = fx.repeatCount & 0xff;
  writeUint16LE(buf, 6, durationSec);
  buf[8] = fx.minPercent & 0xff;
  buf[9] = fx.maxPercent & 0xff;
  buf[10] = resolveEndBehaviorCode(fx.endBehavior);
  buf[11] = validPins.length & 0xff;

  for (let i = 0; i < validPins.length; i++) {
    buf[startHeaderSize + i] = validPins[i]! & 0xff;
  }

  return buf;
};

/** Builds Opcode `0x15` stop frame (`pins = []` stops all running ESP32 effects). */
const buildStopLightingEffectFrame = (
  pins: readonly number[] = [],
  endBehavior: LightingEffectEndBehavior = "restore",
): Uint8Array => {
  const validPins: number[] = [];

  for (
    let i = 0;
    i < pins.length && validPins.length < GENERATED_PROTOCOL_BOUNDS.MAX_LIGHTING_EFFECT_PINS;
    i++
  ) {
    const pin = pins[i];
    if (pin !== undefined && isValidManagedPin(pin)) validPins.push(pin);
  }

  const stopHeaderSize = GENERATED_PROTOCOL_SIZES.LIGHTING_EFFECT_STOP_HEADER_SIZE;
  const buf = new Uint8Array(stopHeaderSize + validPins.length);

  buf[0] = MQTT_OPCODES.LIGHTING_EFFECT;
  buf[1] = GENERATED_PROTOCOL_FLAGS.LIGHTING_EFFECT_CMD_STOP;
  buf[2] = resolveEndBehaviorCode(endBehavior);
  buf[3] = validPins.length & 0xff;

  for (let i = 0; i < validPins.length; i++) {
    buf[stopHeaderSize + i] = validPins[i]! & 0xff;
  }

  return buf;
};

export const publishStartLightingEffect = (params: {
  pins: readonly number[];
  effect: RuleEffectConfig;
  durationSec?: number;
}): boolean => {
  const buf = buildStartLightingEffectFrame(params);

  return dispatchSegmentBinaryCommand(
    buf,
    `Published lighting_effect start(0x15): type=${params.effect.effectType} pins=${buf[11]}`,
  );
};

export const publishStopLightingEffect = (
  pins: readonly number[] = [],
  endBehavior: LightingEffectEndBehavior = "restore",
): boolean => {
  const buf = buildStopLightingEffectFrame(pins, endBehavior);

  return dispatchSegmentBinaryCommand(buf, `Published lighting_effect stop(0x15): pins=${buf[3]}`);
};
