import type { Segment } from "@/features/iot/hooks/store/types";
import { isJsonNumber } from "@/lib/json";
import type { AddVirtualSegmentCommand, AnalogRangeRule } from "../ports";
import {
  AUX_CHIP_CODE_MAP,
  type AuxNodeConfig,
  type ConditionLogic,
  type MacroAnalogOutputOperator,
  type RuleGuardCondition,
} from "@/features/iot/services/config/types";
import {
  type AnalogInputSegmentOptions,
  analogInputDisplayToRawValue,
  clampAdcResolution,
  getAnalogInputDisplayRange,
  normalizeAnalogInputInterpretation,
  isAnalogInputType,
  normalizeAnalogInputConfig,
  percentToAdcValue,
} from "@/features/iot/utils/analogInput";
import {
  type AnalogSegmentOptions,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputType,
  MAX_ANALOG_OUTPUT_VALUE,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import {
  AUX_NODE_NAME_MAX_BYTES,
  isValidManagedPin,
  isValidRemotePin,
  isVirtualPin,
  MAX_AUX_NODES,
  MAX_AUX_PIN_CAPACITY,
  parseAndValidateMac,
  truncateUtf8Bytes,
} from "@/features/iot/utils/auxNodeUtils";
import { sendLocalWsBinaryFrame } from "../localWs/client";
import { publishMqttCommand } from "./client";
import { getAnalogRangeActions } from "@/features/iot/utils/analogRangeActions";
import {
  type LightingEffectEndBehavior,
  normalizeRuleEffectConfig,
  type RuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import {
  ANALOG_INPUT_CONFIG_BASE_SIZE,
  ANALOG_INPUT_CONFIG_WITH_RES_SIZE,
  ANALOG_INPUT_SEGMENT_EXT_SIZE,
  ANALOG_RANGE_HEADER_SIZE,
  ANALOG_RANGE_RECORD_SIZE,
  ANALOG_RANGE_V3_RECORD_HEADER_SIZE,
  ANALOG_RANGE_ACTION_SIZE,
  ANALOG_SEGMENT_EXT_SIZE,
  AUX_NODE_DELETE_CASCADE_FLAG,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_RULES,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
  MQTT_OPCODES,
  PIN_STATE_HIGH,
  PIN_STATE_LOW,
  READ_ANALOG_INPUT_BUFFER_SIZE,
  RULE_ACTION_SIZE,
  RULE_ANALOG_ACTION_SIZE,
  RULE_CONDITION_SIZE,
  RULE_CONDITIONAL_ACTION_BASE_SIZE,
  RULE_EFFECT_TRAILER_SIZE,
  RULE_TARGET_VALUE_BOOLEAN,
} from "./protocol";

const textEncoder = new TextEncoder();

function dispatchSegmentBinaryCommand(buf: Uint8Array, logLabel: string): boolean {
  if (sendLocalWsBinaryFrame(buf)) {
    return true;
  }

  return publishMqttCommand(buf, logLabel);
}

type UpsertAuxNodeCommand = Pick<
  AuxNodeConfig,
  "nodeId" | "mac" | "pinCapacity" | "chipType" | "name"
>;

export interface RuleActionFrameInput {
  reqHold: number;
  targetPin: string;
  actionOn: boolean;
  actionType?: number;
  delay?: number;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

function packRuleActionType(action: RuleActionFrameInput): number {
  const timing = Math.min(2, Math.max(0, Math.round(action.actionType ?? 0)));

  const mode =
    action.analogMode === "step"
      ? 1
      : action.analogMode === "power"
        ? 2
        : action.analogMode === "effect"
          ? 3
          : 0;

  const stepUnit = action.stepUnit === "raw" ? 1 : 0;
  const powerToggle = action.powerToggle === true ? 1 : 0;

  return timing | (mode << 2) | (stepUnit << 4) | (powerToggle << 5);
}

function writeBinaryEffectTrailer(
  buf: Uint8Array,
  view: DataView,
  offset: number,
  rawEffect?: RuleEffectConfig,
): number {
  const fx = normalizeRuleEffectConfig(rawEffect, rawEffect?.effectType === "fade");
  const typeBit = fx.effectType === "fade" ? 0x01 : 0x00;
  const endBits = fx.endBehavior === "off" ? 1 : fx.endBehavior === "on" ? 2 : 0;

  view.setUint16(offset, fx.intervalMs, true);
  buf[offset + 2] = fx.repeatCount & 0xff;
  buf[offset + 3] = fx.minPercent & 0xff;
  buf[offset + 4] = fx.maxPercent & 0xff;
  buf[offset + 5] = typeBit | (endBits << 1);

  return offset + RULE_EFFECT_TRAILER_SIZE;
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

function writeTrailingSegmentMetadata(
  buf: Uint8Array,
  startOffset: number,
  isAnalogOutput: boolean,
  isAnalogInput: boolean,
  analogOptions?: AnalogSegmentOptions,
  analogInputOptions?: AnalogInputSegmentOptions,
): void {
  let offset = startOffset;

  if (isAnalogOutput) {
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const resolution = clampPwmResolution(analogOptions?.pwmResolution);
    const frequency = clampPwmFrequency(analogOptions?.pwmFrequency);
    const initialValue = clampAnalogValue(analogOptions?.initialValue ?? 0, resolution);

    buf[offset++] = resolution;
    view.setUint16(offset, frequency, true);
    offset += 2;
    view.setUint16(offset, initialValue, true);
  } else if (isAnalogInput) {
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const normalized = normalizeAnalogInputConfig(analogInputOptions);

    buf[offset++] = normalized.adcResolution;
    view.setUint16(offset, normalized.adcSampleIntervalMs, true);
    offset += 2;
    view.setUint16(offset, normalized.adcDeltaThreshold, true);
    offset += 2;
    view.setUint16(offset, normalized.adcHighThreshold, true);
    offset += 2;
    view.setUint16(offset, normalized.adcLowThreshold, true);
  }
}

export const buildAddSegmentFrame = (
  id: string,
  type: string,
  pin: number,
  value: boolean,
  analogOptions?: AnalogSegmentOptions,
  analogInputOptions?: AnalogInputSegmentOptions,
): Uint8Array => {
  const idBytes = truncateUtf8Bytes(id, 31);
  const typeBytes = truncateUtf8Bytes(type, 31);
  const isAnalogOutput = isAnalogOutputType(type);
  const isAnalogInput = isAnalogInputType(type);
  const baseSize = 3 + idBytes.length + 1 + typeBytes.length + 1;

  const extSize = isAnalogOutput
    ? ANALOG_SEGMENT_EXT_SIZE
    : isAnalogInput
      ? ANALOG_INPUT_SEGMENT_EXT_SIZE
      : 0;

  const buf = new Uint8Array(baseSize + extSize);

  buf[0] = MQTT_OPCODES.ADD_SEGMENT;
  buf[1] = pin & 0xff;
  buf[2] = isAnalogOutput || isAnalogInput ? PIN_STATE_LOW : value ? PIN_STATE_HIGH : PIN_STATE_LOW;

  let offset = 3;
  buf.set(idBytes, offset);
  offset += idBytes.length;
  buf[offset++] = 0;
  buf.set(typeBytes, offset);
  offset += typeBytes.length;
  buf[offset++] = 0;

  writeTrailingSegmentMetadata(
    buf,
    offset,
    isAnalogOutput,
    isAnalogInput,
    analogOptions,
    analogInputOptions,
  );

  return buf;
};

export const publishAddSegmentCommand = (
  id: string,
  type: string,
  pin: number,
  value: boolean,
  analogOptions?: AnalogSegmentOptions,
  analogInputOptions?: AnalogInputSegmentOptions,
) => {
  const buf = buildAddSegmentFrame(id, type, pin, value, analogOptions, analogInputOptions);
  dispatchSegmentBinaryCommand(buf, `Published add_segment: pin=${pin} id=${id} type=${type}`);
};

/**
 * Builds Opcode `0x0F` (`UPSERT_AUX_NODE`) binary frame:
 * `[0x0F][nodeId:u8 (1..16)][mac:6B][pinCapacity:u8 (1..32)][chipType:u8 (0..5)][name_utf8(<=31B)...][0x00]`.
 */
export const buildUpsertAuxNodeFrame = (node: UpsertAuxNodeCommand | AuxNodeConfig): Uint8Array => {
  if (!Number.isInteger(node.nodeId) || node.nodeId < 1 || node.nodeId > MAX_AUX_NODES) {
    throw new RangeError(`Invalid auxiliary nodeId: ${node.nodeId}`);
  }

  if (
    !Number.isInteger(node.pinCapacity) ||
    node.pinCapacity < 1 ||
    node.pinCapacity > MAX_AUX_PIN_CAPACITY
  ) {
    throw new RangeError(`Invalid auxiliary pinCapacity: ${node.pinCapacity}`);
  }

  const macRes = parseAndValidateMac(node.mac);

  if (!macRes.ok) {
    throw new RangeError(macRes.error);
  }

  const chipCode = AUX_CHIP_CODE_MAP[node.chipType] ?? 0;
  const nameBytes = truncateUtf8Bytes(node.name, AUX_NODE_NAME_MAX_BYTES);

  // Header: 1 (opcode) + 1 (nodeId) + 6 (mac) + 1 (pinCapacity) + 1 (chipType) = 10 bytes
  const buf = new Uint8Array(10 + nameBytes.length + 1);
  buf[0] = MQTT_OPCODES.UPSERT_AUX_NODE;
  buf[1] = node.nodeId & 0xff;
  buf.set(macRes.bytes, 2);
  buf[8] = node.pinCapacity & 0xff;
  buf[9] = chipCode & 0xff;
  buf.set(nameBytes, 10);
  buf[10 + nameBytes.length] = 0;

  return buf;
};

export const publishUpsertAuxNodeCommand = (
  node: UpsertAuxNodeCommand | AuxNodeConfig,
): boolean => {
  const buf = buildUpsertAuxNodeFrame(node);

  return dispatchSegmentBinaryCommand(
    buf,
    `Published upsert_aux_node(0x0F): nodeId=${node.nodeId} mac=${node.mac} cap=${node.pinCapacity}`,
  );
};

export interface DeleteAuxNodeFrameOptions {
  cascadeSegments?: boolean;
  mac?: string;
}

function isDeleteAuxNodeFrameOptions(
  value: boolean | DeleteAuxNodeFrameOptions,
): value is DeleteAuxNodeFrameOptions {
  return typeof value === "object" && value !== null;
}

/**
 * Builds Opcode `0x10` (`DELETE_AUX_NODE`) binary frame:
 * `[0x10][nodeId:u8 (0..16)][flags:u8 (bit0=cascadeSegments)][optional mac:6B]`.
 */
export const buildDeleteAuxNodeFrame = (
  nodeId: number,
  cascadeOrOptions: boolean | DeleteAuxNodeFrameOptions = true,
  macArg?: string,
): Uint8Array => {
  if (!Number.isInteger(nodeId) || nodeId < 0 || nodeId > MAX_AUX_NODES) {
    throw new RangeError(`Invalid auxiliary nodeId: ${nodeId}`);
  }

  const cascadeSegments = isDeleteAuxNodeFrameOptions(cascadeOrOptions)
    ? (cascadeOrOptions.cascadeSegments ?? true)
    : cascadeOrOptions;

  const mac = isDeleteAuxNodeFrameOptions(cascadeOrOptions) ? cascadeOrOptions.mac : macArg;

  const parsedMac = mac ? parseAndValidateMac(mac) : null;
  const hasValidMac = Boolean(parsedMac?.ok);

  if (nodeId === 0 && !hasValidMac) {
    throw new RangeError("Deleting auxiliary node requires a valid nodeId (1..16) or MAC address.");
  }

  const flags = cascadeSegments ? AUX_NODE_DELETE_CASCADE_FLAG : 0x00;
  const buf = new Uint8Array(hasValidMac ? 9 : 3);
  buf[0] = MQTT_OPCODES.DELETE_AUX_NODE;
  buf[1] = nodeId & 0xff;
  buf[2] = flags;

  if (parsedMac?.ok) {
    buf.set(parsedMac.bytes, 3);
  }

  return buf;
};

export const publishDeleteAuxNodeCommand = (
  nodeId: number,
  cascadeOrOptions: boolean | DeleteAuxNodeFrameOptions = true,
  macArg?: string,
): boolean => {
  const cascadeSegments = isDeleteAuxNodeFrameOptions(cascadeOrOptions)
    ? (cascadeOrOptions.cascadeSegments ?? true)
    : cascadeOrOptions;

  const mac = isDeleteAuxNodeFrameOptions(cascadeOrOptions) ? cascadeOrOptions.mac : macArg;
  const buf = buildDeleteAuxNodeFrame(nodeId, cascadeSegments, mac);

  return dispatchSegmentBinaryCommand(
    buf,
    `Published delete_aux_node(0x10): nodeId=${nodeId} cascade=${cascadeSegments}${mac ? ` mac=${mac}` : ""}`,
  );
};

/**
 * Builds Opcode `0x11` (`ADD_VIRTUAL_SEGMENT`) binary frame:
 * `[0x11][virtualPin:u8 (40..127)][nodeId:u8 (1..16)][remotePin:u8 (0..39)][initState:u8][id...][0x00][type...][0x00][optional 5B PWM or 9B ADC metadata]`.
 */
export const buildAddVirtualSegmentFrame = (input: AddVirtualSegmentCommand): Uint8Array => {
  if (!isVirtualPin(input.virtualPin)) {
    throw new RangeError(`Invalid virtualPin (expected 40..127): ${input.virtualPin}`);
  }

  if (!Number.isInteger(input.nodeId) || input.nodeId < 1 || input.nodeId > MAX_AUX_NODES) {
    throw new RangeError(`Invalid auxiliary nodeId (expected 1..16): ${input.nodeId}`);
  }

  if (!isValidRemotePin(input.remotePin)) {
    throw new RangeError(`Invalid remotePin (expected 0..39): ${input.remotePin}`);
  }

  const idBytes = truncateUtf8Bytes(input.id, 31);
  const typeBytes = truncateUtf8Bytes(input.type, 31);
  const isAnalogOutput = isAnalogOutputType(input.type);
  const isAnalogInput = isAnalogInputType(input.type);
  const baseSize = 5 + idBytes.length + 1 + typeBytes.length + 1;

  const extSize = isAnalogOutput
    ? ANALOG_SEGMENT_EXT_SIZE
    : isAnalogInput
      ? ANALOG_INPUT_SEGMENT_EXT_SIZE
      : 0;

  const buf = new Uint8Array(baseSize + extSize);

  buf[0] = MQTT_OPCODES.ADD_VIRTUAL_SEGMENT;
  buf[1] = input.virtualPin & 0xff;
  buf[2] = input.nodeId & 0xff;
  buf[3] = input.remotePin & 0xff;
  buf[4] =
    isAnalogOutput || isAnalogInput
      ? PIN_STATE_LOW
      : input.initState
        ? PIN_STATE_HIGH
        : PIN_STATE_LOW;

  let offset = 5;
  buf.set(idBytes, offset);
  offset += idBytes.length;
  buf[offset++] = 0;
  buf.set(typeBytes, offset);
  offset += typeBytes.length;
  buf[offset++] = 0;

  writeTrailingSegmentMetadata(
    buf,
    offset,
    isAnalogOutput,
    isAnalogInput,
    input.analogOptions,
    input.analogInputOptions,
  );

  return buf;
};

export const publishAddVirtualSegmentCommand = (input: AddVirtualSegmentCommand): boolean => {
  const buf = buildAddVirtualSegmentFrame(input);

  return dispatchSegmentBinaryCommand(
    buf,
    `Published add_virtual_segment(0x11): vPin=${input.virtualPin} nodeId=${input.nodeId} rPin=${input.remotePin} id=${input.id} type=${input.type}`,
  );
};

/**
 * Builds Opcode `0x0C` (`UPDATE_ANALOG_INPUT_CONFIG`) binary frame (10 or 11 bytes):
 * `[0x0C][pin:u8][sint:u16LE][delta:u16LE][ath:u16LE][atl:u16LE]` + optional `[res:u8]`.
 */
export const buildUpdateAnalogInputConfigFrame = (
  pin: number,
  config: AnalogInputSegmentOptions,
): Uint8Array => {
  const includeResolution =
    config.adcResolution !== undefined &&
    Number.isFinite(config.adcResolution) &&
    config.adcResolution > 0;

  const normalized = normalizeAnalogInputConfig({
    ...config,
    adcResolution: includeResolution ? clampAdcResolution(config.adcResolution) : undefined,
  });

  const buf = new Uint8Array(
    includeResolution ? ANALOG_INPUT_CONFIG_WITH_RES_SIZE : ANALOG_INPUT_CONFIG_BASE_SIZE,
  );

  const view = new DataView(buf.buffer);

  buf[0] = MQTT_OPCODES.UPDATE_ANALOG_INPUT_CONFIG;
  buf[1] = pin & 0xff;
  view.setUint16(2, normalized.adcSampleIntervalMs, true);
  view.setUint16(4, normalized.adcDeltaThreshold, true);
  view.setUint16(6, normalized.adcHighThreshold, true);
  view.setUint16(8, normalized.adcLowThreshold, true);

  if (includeResolution) {
    buf[10] = normalized.adcResolution;
  }

  return buf;
};

export const publishUpdateAnalogInputConfigCommand = (
  pin: number,
  config: AnalogInputSegmentOptions,
): boolean => {
  const buf = buildUpdateAnalogInputConfigFrame(pin, config);

  return dispatchSegmentBinaryCommand(
    buf,
    `Published update_analog_input_config(0x0C): pin=${pin} size=${buf.length}b`,
  );
};

/**
 * Builds the 2-byte Opcode `0x0D` (`READ_ANALOG_INPUT`) binary frame: `[0x0D][pin:u8]`.
 */
export const buildReadAnalogInputFrame = (pin: number): Uint8Array => {
  const buf = new Uint8Array(READ_ANALOG_INPUT_BUFFER_SIZE);
  buf[0] = MQTT_OPCODES.READ_ANALOG_INPUT;
  buf[1] = pin & 0xff;

  return buf;
};

export const publishReadAnalogInputCommand = (pin: number): boolean => {
  const buf = buildReadAnalogInputFrame(pin);

  return dispatchSegmentBinaryCommand(buf, `Published read_analog_input(0x0D): pin=${pin}`);
};

export const buildDeleteSegmentFrame = (id: string, pin?: number | string): Uint8Array => {
  const idBytes = textEncoder.encode(id.slice(0, 31));

  const parsedPin =
    pin !== undefined && pin !== null && String(pin).trim() !== "" ? Number(pin) : Number.NaN;

  const hasValidPin = isValidManagedPin(parsedPin);

  const buf = new Uint8Array(1 + idBytes.length + 1 + (hasValidPin ? 1 : 0));
  buf[0] = MQTT_OPCODES.DELETE_SEGMENT;
  buf.set(idBytes, 1);
  buf[1 + idBytes.length] = 0;

  if (hasValidPin) {
    buf[1 + idBytes.length + 1] = parsedPin & 0xff;
  }

  return buf;
};

export const publishDeleteSegmentCommand = (id: string, pin?: number | string) => {
  const buf = buildDeleteSegmentFrame(id, pin);
  dispatchSegmentBinaryCommand(
    buf,
    pin !== undefined
      ? `Published delete_segment: id=${id}, pin=${pin}`
      : `Published delete_segment: id=${id}`,
  );
};

const RULE_CONDITION_OP_CODE: Record<MacroAnalogOutputOperator, number> = {
  is_on: 0,
  is_off: 1,
  gt: 2,
  gte: 3,
  lt: 4,
  lte: 5,
  eq: 6,
  between: 7,
  outside: 8,
};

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

function encodeConditionListForWire(
  conditions?: readonly RuleGuardCondition[],
  logic?: ConditionLogic,
  segments?: readonly Pick<
    Segment,
    | "pin"
    | "type"
    | "adcResolution"
    | "pwmResolution"
    | "analogInputSource"
    | "analogInterpretation"
  >[],
): EncodedRuleConditionList {
  const enabled = (conditions ?? [])
    .filter((c) => c.enabled !== false && String(c.sourcePin ?? "").trim().length > 0)
    .slice(0, MAX_RULE_CONDITIONS_PER_ACTION);

  const items: EncodedRuleCondition[] = [];

  for (let i = 0; i < enabled.length; i++) {
    const c = enabled[i];
    const parsedPin = Number.parseInt(String(c.sourcePin).trim(), 10);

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

    const op: MacroAnalogOutputOperator =
      c.operator ?? (c.parameter === "analog_output" ? "is_on" : "gt");

    const opCode = RULE_CONDITION_OP_CODE[op] ?? 2;

    if (op === "is_on" || op === "is_off") {
      items.push({ sourcePin: parsedPin, opCode, value: 0, maxValue: 0 });
      continue;
    }

    const matchedSeg = segments?.find((s) => s.pin.trim() === String(parsedPin));
    const preserveInterpretedPrecision = c.parameter === "analog_input" && c.unit === "interpreted";

    const rawValInput = isJsonNumber(c.value)
      ? Math.max(0, preserveInterpretedPrecision ? c.value : Math.round(c.value))
      : 0;

    const rawMaxInput = isJsonNumber(c.maxValue)
      ? Math.max(0, preserveInterpretedPrecision ? c.maxValue : Math.round(c.maxValue))
      : rawValInput;

    const resolveVal = (v: number): number => {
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
    };

    const value = resolveVal(rawValInput);
    const maxValue = op === "between" || op === "outside" ? resolveVal(rawMaxInput) : 0;
    items.push({
      sourcePin: parsedPin,
      opCode,
      value: op === "between" || op === "outside" ? Math.min(value, maxValue) : value,
      maxValue: op === "between" || op === "outside" ? Math.max(value, maxValue) : 0,
    });
  }

  const logicBit = logic === "or" ? 0x10 : 0x00;

  return {
    metaByte: (items.length & 0x0f) | logicBit,
    items,
  };
}

function writeRuleActionChunk(
  buf: Uint8Array,
  view: DataView,
  startOffset: number,
  actions: RuleActionFrameInput[],
): number {
  let offset = startOffset;
  buf[offset++] = actions.length;

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    buf[offset++] = (Number(a.targetPin || -1) | 0) & 0xff;
    view.setInt32(offset, a.reqHold ?? 0, true);
    offset += 4;
    buf[offset++] = a.actionOn ? 1 : 0;
    buf[offset++] = a.actionType || 0;
    view.setInt32(offset, a.delay || 0, true);
    offset += 4;
  }

  return offset;
}

function writeRuleAnalogActionChunk(
  buf: Uint8Array,
  view: DataView,
  startOffset: number,
  actions: RuleActionFrameInput[],
): number {
  let offset = startOffset;
  buf[offset++] = actions.length;

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];

    const isExplicitSet =
      (a.analogMode === undefined || a.analogMode === "set") &&
      hasExplicitAnalogTargetValue(a.targetValue);

    const clampedTargetValue = encodeRuleActionTargetValue(a);

    buf[offset++] = (Number(a.targetPin || -1) | 0) & 0xff;
    view.setInt32(offset, a.reqHold ?? 0, true);
    offset += 4;
    buf[offset++] = isExplicitSet ? (clampedTargetValue > 0 ? 1 : 0) : a.actionOn ? 1 : 0;
    buf[offset++] = packRuleActionType(a);
    view.setInt32(offset, a.delay || 0, true);
    offset += 4;
    view.setInt16(offset, clampedTargetValue, true);
    offset += 2;

    if (a.analogMode === "effect") {
      offset = writeBinaryEffectTrailer(buf, view, offset, a.effectConfig);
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

  const bufSize = 4 + highLen * RULE_ACTION_SIZE + lowLen * RULE_ACTION_SIZE;

  const buf = new Uint8Array(bufSize);
  const view = new DataView(buf.buffer);

  buf[0] = MQTT_OPCODES.UPDATE_RULE;
  let offset = 1;
  buf[offset++] = inputPin;

  offset = writeRuleActionChunk(buf, view, offset, highActions);
  writeRuleActionChunk(buf, view, offset, lowActions);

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

  const hi = highActions.slice(0, MAX_RULE_ACTIONS_PER_SIDE);
  const lo = lowActions.slice(0, MAX_RULE_ACTIONS_PER_SIDE);

  const sideBytes = (side: RuleActionFrameInput[]) =>
    side.reduce(
      (sum, a) =>
        sum + RULE_ANALOG_ACTION_SIZE + (a.analogMode === "effect" ? RULE_EFFECT_TRAILER_SIZE : 0),
      0,
    );

  const bufSize = 4 + sideBytes(hi) + sideBytes(lo);

  const buf = new Uint8Array(bufSize);
  const view = new DataView(buf.buffer);

  buf[0] = MQTT_OPCODES.UPDATE_RULE_ANALOG;
  let offset = 1;
  buf[offset++] = inputPin;

  offset = writeRuleAnalogActionChunk(buf, view, offset, hi);
  writeRuleAnalogActionChunk(buf, view, offset, lo);

  return buf;
};

function hasEnabledGuardConditions(conditions?: readonly RuleGuardCondition[]): boolean {
  return Boolean(
    conditions?.some((c) => c.enabled !== false && String(c.sourcePin ?? "").trim().length > 0),
  );
}

/**
 * Builds Opcode `0x12` (`UPDATE_RULE_CONDITIONAL`) binary frame supporting up to
 * 6 actions per side, explicit PWM targetValue, and 0..4 guard conditions per action.
 */
const buildUpdateRuleConditionalFrame = (
  inputPin: number,
  highActions: RuleActionFrameInput[] = [],
  lowActions: RuleActionFrameInput[] = [],
  segments?: readonly Pick<
    Segment,
    | "pin"
    | "type"
    | "adcResolution"
    | "pwmResolution"
    | "analogInputSource"
    | "analogInterpretation"
  >[],
): Uint8Array => {
  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  const encodeSide = (actions: RuleActionFrameInput[]) =>
    actions.slice(0, MAX_RULE_ACTIONS_PER_SIDE).map((a) => ({
      action: a,
      cond: encodeConditionListForWire(a.conditions, a.conditionLogic, segments),
    }));

  const hi = encodeSide(highActions);
  const lo = encodeSide(lowActions);

  const sideBytes = (side: ReturnType<typeof encodeSide>) =>
    side.reduce(
      (sum, entry) =>
        sum +
        RULE_CONDITIONAL_ACTION_BASE_SIZE +
        entry.cond.items.length * RULE_CONDITION_SIZE +
        (entry.action.analogMode === "effect" ? RULE_EFFECT_TRAILER_SIZE : 0),
      0,
    );

  const buf = new Uint8Array(4 + sideBytes(hi) + sideBytes(lo));
  const view = new DataView(buf.buffer);
  buf[0] = MQTT_OPCODES.UPDATE_RULE_CONDITIONAL;
  let offset = 1;
  buf[offset++] = inputPin & 0xff;

  const writeSide = (side: ReturnType<typeof encodeSide>) => {
    buf[offset++] = side.length;

    for (let i = 0; i < side.length; i++) {
      const { action: a, cond } = side[i];

      const isExplicitSet =
        (a.analogMode === undefined || a.analogMode === "set") &&
        hasExplicitAnalogTargetValue(a.targetValue);

      const clampedTargetValue = encodeRuleActionTargetValue(a);

      buf[offset++] = (Number(a.targetPin || -1) | 0) & 0xff;
      view.setInt32(offset, a.reqHold ?? 0, true);
      offset += 4;
      buf[offset++] = isExplicitSet ? (clampedTargetValue > 0 ? 1 : 0) : a.actionOn ? 1 : 0;
      buf[offset++] = packRuleActionType(a);
      view.setInt32(offset, a.delay || 0, true);
      offset += 4;
      view.setInt16(offset, clampedTargetValue, true);
      offset += 2;
      buf[offset++] = cond.metaByte;

      for (let c = 0; c < cond.items.length; c++) {
        const item = cond.items[c];
        buf[offset++] = item.sourcePin & 0xff;
        buf[offset++] = item.opCode & 0xff;
        view.setUint16(offset, item.value, true);
        offset += 2;
        view.setUint16(offset, item.maxValue, true);
        offset += 2;
      }

      if (a.analogMode === "effect") {
        offset = writeBinaryEffectTrailer(buf, view, offset, a.effectConfig);
      }
    }
  };

  writeSide(hi);
  writeSide(lo);

  return buf;
};

export const publishUpdateRuleCommand = (
  inputPin: number,
  highActions: RuleActionFrameInput[] = [],
  lowActions: RuleActionFrameInput[] = [],
  segments?: readonly Pick<
    Segment,
    | "pin"
    | "type"
    | "adcResolution"
    | "pwmResolution"
    | "analogInputSource"
    | "analogInterpretation"
  >[],
): boolean => {
  const usesConditional =
    highActions.length > 4 ||
    lowActions.length > 4 ||
    highActions.some((a) => hasEnabledGuardConditions(a.conditions)) ||
    lowActions.some((a) => hasEnabledGuardConditions(a.conditions));

  const usesAnalogTargets =
    highActions.some(
      (a) =>
        hasExplicitAnalogTargetValue(a.targetValue) ||
        a.analogMode === "step" ||
        a.analogMode === "power" ||
        a.analogMode === "effect" ||
        a.powerToggle === true,
    ) ||
    lowActions.some(
      (a) =>
        hasExplicitAnalogTargetValue(a.targetValue) ||
        a.analogMode === "step" ||
        a.analogMode === "power" ||
        a.analogMode === "effect" ||
        a.powerToggle === true,
    );

  const buf = usesConditional
    ? buildUpdateRuleConditionalFrame(inputPin, highActions, lowActions, segments)
    : usesAnalogTargets
      ? buildUpdateRuleAnalogFrame(inputPin, highActions, lowActions)
      : buildUpdateRuleFrame(inputPin, highActions, lowActions);

  const label = usesConditional
    ? "update_rule_conditional(0x12)"
    : usesAnalogTargets
      ? "update_rule_analog(0x0B)"
      : "update_rule(0x05)";

  return dispatchSegmentBinaryCommand(
    buf,
    `Published ${label}: input_pin=${inputPin} size=${buf.length}b`,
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

  const activeRanges = ranges.filter((r) => r.enabled !== false).slice(0, MAX_ANALOG_RANGE_RULES);

  const buf = new Uint8Array(
    ANALOG_RANGE_HEADER_SIZE + activeRanges.length * ANALOG_RANGE_RECORD_SIZE,
  );

  const view = new DataView(buf.buffer);

  buf[0] = MQTT_OPCODES.UPDATE_ANALOG_RANGE_RULES;
  buf[1] = inputPin & 0xff;
  buf[2] = activeRanges.length & 0xff;

  let offset = ANALOG_RANGE_HEADER_SIZE;

  for (let i = 0; i < activeRanges.length; i++) {
    const r = activeRanges[i];

    const minVal = Math.max(
      0,
      Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(Math.min(r.minValue, r.maxValue))),
    );

    const maxVal = Math.max(
      0,
      Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(Math.max(r.minValue, r.maxValue))),
    );

    const hysteresis = Math.max(0, Math.min(2047, Math.round(r.hysteresis ?? 0)));

    const parsedTargetPin = isJsonNumber(r.targetPin)
      ? r.targetPin
      : Number.parseInt(String(r.targetPin).trim(), 10);

    const targetPin = Number.isInteger(parsedTargetPin) ? parsedTargetPin : -1;
    const hasAnalogTarget = hasExplicitAnalogTargetValue(r.targetValue);

    const targetValue = hasExplicitAnalogTargetValue(r.targetValue)
      ? Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(r.targetValue)))
      : RULE_TARGET_VALUE_BOOLEAN;

    const actionState = hasAnalogTarget ? targetValue > 0 : Boolean(r.actionState);
    const actionType = (r.actionType ?? 0) & 0x03;
    const triggerMode = r.triggerMode === 1 || r.triggerMode === "exit" ? 1 : 0;
    const flags = (actionState ? 0x01 : 0x00) | (actionType << 1) | (triggerMode << 3);

    view.setUint16(offset + 0, minVal, true);
    view.setUint16(offset + 2, maxVal, true);
    view.setUint16(offset + 4, hysteresis, true);
    view.setInt8(offset + 6, targetPin);
    buf[offset + 7] = flags;
    buf[offset + 8] = Math.min(60, Math.max(0, Math.round(r.delay ?? 0)));
    view.setInt16(offset + 9, targetValue, true);
    buf[offset + 11] = 0;
    offset += ANALOG_RANGE_RECORD_SIZE;
  }

  return buf;
};

/** @alias */
export const buildUpdateAnalogRangeRulesFrame = encodeUpdateAnalogRangeRulesFrame;

/**
 * Encodes Opcode `0x13` (`UPDATE_ANALOG_RANGE_RULES_CONDITIONAL`) Little-Endian binary frame:
 * Header: `[0x13][inputPin:u8][rangeCount:u8]` + variable-length 12B record + `condCount * 6B`.
 */
/**
 * Opcode 0x14 carries independent ordered enter/exit action batches per ADC range.
 */
export const encodeUpdateAnalogRangeRulesV3Frame = (
  inputPin: number,
  ranges: readonly AnalogRangeRule[] = [],
  segments?: readonly Pick<
    Segment,
    | "pin"
    | "type"
    | "adcResolution"
    | "pwmResolution"
    | "analogInputSource"
    | "analogInterpretation"
  >[],
): Uint8Array => {
  if (!isValidManagedPin(inputPin)) {
    throw new RangeError(`Invalid input pin (expected 0..127): ${inputPin}`);
  }

  const activeRanges = ranges
    .filter((range) => range.enabled !== false)
    .slice(0, MAX_ANALOG_RANGE_RULES)
    .map((range) => ({
      range,
      enterActions: getAnalogRangeActions(range, "enter").slice(0, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE),
      exitActions: getAnalogRangeActions(range, "exit").slice(0, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE),
      conditions: encodeConditionListForWire(range.conditions, range.conditionLogic, segments),
    }));

  const actionExtraBytes = (actions: readonly { analogMode?: string }[]) =>
    actions.reduce(
      (acc, act) => acc + (act.analogMode === "effect" ? RULE_EFFECT_TRAILER_SIZE : 0),
      0,
    );

  const totalSize = activeRanges.reduce(
    (size, entry) =>
      size +
      ANALOG_RANGE_V3_RECORD_HEADER_SIZE +
      entry.conditions.items.length * RULE_CONDITION_SIZE +
      (entry.enterActions.length + entry.exitActions.length) * ANALOG_RANGE_ACTION_SIZE +
      actionExtraBytes(entry.enterActions) +
      actionExtraBytes(entry.exitActions),
    ANALOG_RANGE_HEADER_SIZE,
  );

  const buffer = new Uint8Array(totalSize);
  const view = new DataView(buffer.buffer);
  buffer[0] = MQTT_OPCODES.UPDATE_ANALOG_RANGE_RULES_V3;
  buffer[1] = inputPin & 0xff;
  buffer[2] = activeRanges.length & 0xff;
  let offset = ANALOG_RANGE_HEADER_SIZE;

  const writeAction = (action: {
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
  }) => {
    const parsedPin = isJsonNumber(action.targetPin)
      ? action.targetPin
      : Number.parseInt(String(action.targetPin).trim(), 10);

    const targetPin = Number.isInteger(parsedPin) ? parsedPin : -1;

    const targetValue = encodeRuleActionTargetValue({
      reqHold: 0,
      targetPin: String(action.targetPin),
      actionOn: Boolean(action.actionState),
      targetValue: action.targetValue,
      analogMode: action.analogMode,
      stepDelta: action.stepDelta,
      stepUnit: action.stepUnit,
      powerToggle: action.powerToggle,
      effectConfig: action.effectConfig,
    });

    const isExplicitSet =
      (action.analogMode === undefined || action.analogMode === "set") && targetValue >= 0;

    const actionState = isExplicitSet ? targetValue > 0 : Boolean(action.actionState);
    const actionType = Math.min(2, Math.max(0, Math.round(action.actionType ?? 0)));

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
    const delay = Math.min(60, Math.max(0, Math.round(action.delay ?? 0)));

    const flags =
      (actionState ? 0x01 : 0x00) |
      (actionType << 1) |
      (analogMode << 3) |
      (stepUnit << 5) |
      (powerToggle << 6);

    view.setInt8(offset, targetPin);
    buffer[offset + 1] = flags;
    buffer[offset + 2] = delay;
    view.setInt16(offset + 3, targetValue, true);
    offset += ANALOG_RANGE_ACTION_SIZE;

    if (action.analogMode === "effect") {
      offset = writeBinaryEffectTrailer(buffer, view, offset, action.effectConfig);
    }
  };

  for (const entry of activeRanges) {
    const range = entry.range;

    const minValue = Math.max(
      0,
      Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(Math.min(range.minValue, range.maxValue))),
    );

    const maxValue = Math.max(
      0,
      Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.round(Math.max(range.minValue, range.maxValue))),
    );

    const hysteresis = Math.max(0, Math.min(2047, Math.round(range.hysteresis ?? 0)));
    view.setUint16(offset, minValue, true);
    view.setUint16(offset + 2, maxValue, true);
    view.setUint16(offset + 4, hysteresis, true);
    buffer[offset + 6] = range.enabled === false ? 0 : 1;
    buffer[offset + 7] = entry.enterActions.length;
    buffer[offset + 8] = entry.exitActions.length;
    buffer[offset + 9] = entry.conditions.metaByte;
    offset += ANALOG_RANGE_V3_RECORD_HEADER_SIZE;

    for (const condition of entry.conditions.items) {
      buffer[offset++] = condition.sourcePin & 0xff;
      buffer[offset++] = condition.opCode & 0xff;
      view.setUint16(offset, condition.value, true);
      offset += 2;
      view.setUint16(offset, condition.maxValue, true);
      offset += 2;
    }

    for (const action of entry.enterActions) writeAction(action);

    for (const action of entry.exitActions) writeAction(action);
  }

  return buffer;
};

export const publishUpdateAnalogRangeRulesCommand = (
  inputPin: number,
  ranges: readonly AnalogRangeRule[] = [],
  segments?: readonly Pick<
    Segment,
    | "pin"
    | "type"
    | "adcResolution"
    | "pwmResolution"
    | "analogInputSource"
    | "analogInterpretation"
  >[],
): boolean => {
  const buffer = encodeUpdateAnalogRangeRulesV3Frame(inputPin, ranges, segments);

  return dispatchSegmentBinaryCommand(
    buffer,
    `Published update_analog_range_rules_v3(0x14): input_pin=${inputPin} count=${buffer[2]} size=${buffer.length}b`,
  );
};

function resolveEndBehaviorCode(mode: LightingEffectEndBehavior): number {
  return mode === "off" ? 1 : mode === "on" ? 2 : 0;
}

/** Builds Opcode `0x15` start frame for ESP32-autonomous lighting effects. */
const buildStartLightingEffectFrame = (params: {
  pins: readonly number[];
  effect: RuleEffectConfig;
  durationSec?: number;
}): Uint8Array => {
  const validPins = params.pins.filter((pin) => isValidManagedPin(pin)).slice(0, 16);

  if (validPins.length === 0) {
    throw new RangeError("At least one valid managed pin is required for lighting effect");
  }

  const fx = normalizeRuleEffectConfig(params.effect, params.effect.effectType === "fade");
  const durationSec = Math.min(3600, Math.max(0, Math.round(params.durationSec ?? 0)));

  const buf = new Uint8Array(12 + validPins.length);
  const view = new DataView(buf.buffer);
  buf[0] = MQTT_OPCODES.LIGHTING_EFFECT;
  buf[1] = 0x01;
  buf[2] = fx.effectType === "fade" ? 1 : 0;
  view.setUint16(3, fx.intervalMs, true);
  buf[5] = fx.repeatCount & 0xff;
  view.setUint16(6, durationSec, true);
  buf[8] = fx.minPercent & 0xff;
  buf[9] = fx.maxPercent & 0xff;
  buf[10] = resolveEndBehaviorCode(fx.endBehavior);
  buf[11] = validPins.length & 0xff;

  for (let i = 0; i < validPins.length; i++) {
    buf[12 + i] = validPins[i] & 0xff;
  }

  return buf;
};

/** Builds Opcode `0x15` stop frame (`pins = []` stops all running ESP32 effects). */
const buildStopLightingEffectFrame = (
  pins: readonly number[] = [],
  endBehavior: LightingEffectEndBehavior = "restore",
): Uint8Array => {
  const validPins = pins.filter((pin) => isValidManagedPin(pin)).slice(0, 16);
  const buf = new Uint8Array(4 + validPins.length);

  buf[0] = MQTT_OPCODES.LIGHTING_EFFECT;
  buf[1] = 0x00;
  buf[2] = resolveEndBehaviorCode(endBehavior);
  buf[3] = validPins.length & 0xff;

  for (let i = 0; i < validPins.length; i++) {
    buf[4 + i] = validPins[i] & 0xff;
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
