import type { AddVirtualSegmentCommand } from "../ports";
import { AUX_CHIP_CODE_MAP, type AuxNodeConfig } from "@/features/iot/services/config/types";
import {
  type AnalogInputSegmentOptions,
  clampAdcResolution,
  isAnalogInputType,
  normalizeAnalogInputConfig,
} from "@/features/iot/utils/analogInput";
import {
  type AnalogSegmentOptions,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  isAnalogOutputType,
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
import {
  ANALOG_INPUT_SEGMENT_EXT_SIZE,
  ANALOG_SEGMENT_EXT_SIZE,
  AUX_NODE_DELETE_CASCADE_FLAG,
  MQTT_OPCODES,
} from "./protocol";
import { dispatchSegmentBinaryCommand, writeUint16LE } from "./segmentFrameUtils";
import { encodeV2AdcCfg, encodeV2AdcRead, encodeV2SegDel, encodeV2SegUpsert } from "./wireV2";

type UpsertAuxNodeCommand = Pick<
  AuxNodeConfig,
  "nodeId" | "mac" | "pinCapacity" | "chipType" | "name"
>;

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
    const resolution = clampPwmResolution(analogOptions?.pwmResolution);
    const frequency = clampPwmFrequency(analogOptions?.pwmFrequency);
    const initialValue = clampAnalogValue(analogOptions?.initialValue ?? 0, resolution);

    buf[offset++] = resolution;
    writeUint16LE(buf, offset, frequency);
    offset += 2;
    writeUint16LE(buf, offset, initialValue);
  } else if (isAnalogInput) {
    const normalized = normalizeAnalogInputConfig(analogInputOptions);

    buf[offset++] = normalized.adcResolution;
    writeUint16LE(buf, offset, normalized.adcSampleIntervalMs);
    offset += 2;
    writeUint16LE(buf, offset, normalized.adcDeltaThreshold);
    offset += 2;
    writeUint16LE(buf, offset, normalized.adcHighThreshold);
    offset += 2;
    writeUint16LE(buf, offset, normalized.adcLowThreshold);
  }
}

export const buildAddSegmentFrame = (
  id: string,
  type: string,
  pin: number,
  _value: boolean,
  analogOptions?: AnalogSegmentOptions,
  analogInputOptions?: AnalogInputSegmentOptions,
): Uint8Array => {
  const idBytes = truncateUtf8Bytes(id, 31);
  const isAnalogOutput = isAnalogOutputType(type);
  const isAnalogInput = isAnalogInputType(type);
  const extSize = isAnalogOutput
    ? ANALOG_SEGMENT_EXT_SIZE
    : isAnalogInput
      ? ANALOG_INPUT_SEGMENT_EXT_SIZE
      : 0;
  const meta = extSize > 0 ? new Uint8Array(extSize) : undefined;

  if (meta) {
    writeTrailingSegmentMetadata(
      meta,
      0,
      isAnalogOutput,
      isAnalogInput,
      analogOptions,
      analogInputOptions,
    );
  }

  return encodeV2SegUpsert(pin, idBytes, type, meta);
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
  const isAnalogOutput = isAnalogOutputType(input.type);
  const isAnalogInput = isAnalogInputType(input.type);
  const extSize = isAnalogOutput
    ? ANALOG_SEGMENT_EXT_SIZE
    : isAnalogInput
      ? ANALOG_INPUT_SEGMENT_EXT_SIZE
      : 0;
  const meta = extSize > 0 ? new Uint8Array(extSize) : undefined;

  if (meta) {
    writeTrailingSegmentMetadata(
      meta,
      0,
      isAnalogOutput,
      isAnalogInput,
      input.analogOptions,
      input.analogInputOptions,
    );
  }

  return encodeV2SegUpsert(input.virtualPin, idBytes, input.type, meta, {
    nodeId: input.nodeId,
    remotePin: input.remotePin,
  });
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

  const { adcResolution: _prevRes, ...configWithoutRes } = config;
  const normalized = normalizeAnalogInputConfig({
    ...configWithoutRes,
    ...(includeResolution ? { adcResolution: clampAdcResolution(config.adcResolution) } : {}),
  });

  return encodeV2AdcCfg(
    pin,
    normalized.adcSampleIntervalMs,
    normalized.adcDeltaThreshold,
    normalized.adcHighThreshold,
    normalized.adcLowThreshold,
    includeResolution ? normalized.adcResolution : undefined,
  );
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
  return encodeV2AdcRead(pin);
};

export const publishReadAnalogInputCommand = (pin: number): boolean => {
  const buf = buildReadAnalogInputFrame(pin);

  return dispatchSegmentBinaryCommand(buf, `Published read_analog_input(0x0D): pin=${pin}`);
};

export const buildDeleteSegmentFrame = (id: string, pin?: number | string): Uint8Array => {
  const parsedPin =
    pin !== undefined && pin !== null && String(pin).trim() !== "" ? Number(pin) : Number.NaN;

  return encodeV2SegDel(id, isValidManagedPin(parsedPin) ? parsedPin : undefined);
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
