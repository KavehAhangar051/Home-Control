import {
  type DecodedJson,
  isJsonFiniteNumber,
  isJsonRecord,
  type JsonRecord,
} from "../jsonBoundary";
import { decodeV2UplinkFrame, isV2UplinkOpcode } from "../mqtt/wireV2";

export const BLE_CHUNK_MAGIC_0 = 0xa5;
export const BLE_CHUNK_VERSION = 0x01;
export const BLE_CHUNK_FLAG_START = 0x80;
export const BLE_CHUNK_FLAG_END = 0x40;
export const BLE_CHUNK_SEQ_MASK = 0x3f;
export const BLE_CHUNK_HEADER_SIZE = 3;
export const BLE_MAX_PACKET_BYTES = 244;
export const BLE_MAX_TX_BYTES = 1536;
export const BLE_MAX_RX_BYTES = 8192;

const ANALOG_MAX = 4095;
const decoder = new TextDecoder();

export interface BleAckNotification {
  kind: "ack";
  accepted: boolean;
}

export interface BlePinUpdateNotification {
  kind: "pin_update";
  pin: string;
  state: boolean | null;
  value: number | null;
  resolution: number | null;
}

export interface BleAuxNodeAckNotification {
  kind: "aux_node_ack";
  action: "upsert" | "delete";
  id: number | null;
}

export interface BleAuxNodeStatus {
  id: number;
  online: boolean;
}

export interface BleStateSyncNotification {
  kind: "state_sync";
  states: Record<string, boolean>;
  values: Record<string, number>;
  resolutions: Record<string, number>;
  timers: Record<string, number>;
  nodes: BleAuxNodeStatus[];
}

export type BleStateNotification =
  | BleAckNotification
  | BlePinUpdateNotification
  | BleAuxNodeAckNotification
  | BleStateSyncNotification;

/** Splits a payload into raw or `[0xA5, 0x01, flags]` chunked ATT packets. */
export function chunkBlePayload(
  payload: Uint8Array,
  maxPacketBytes = BLE_MAX_PACKET_BYTES,
): Uint8Array[] {
  if (payload.length === 0 || payload.length > BLE_MAX_TX_BYTES) return [];

  if (payload.length <= maxPacketBytes && payload[0] !== BLE_CHUNK_MAGIC_0) {
    return [payload];
  }

  const maxChunkData = Math.max(17, maxPacketBytes - BLE_CHUNK_HEADER_SIZE);
  const packets: Uint8Array[] = [];
  let offset = 0;
  let seq = 0;

  while (offset < payload.length) {
    const remaining = payload.length - offset;
    const sliceLen = Math.min(maxChunkData, remaining);
    const isFirst = offset === 0;
    const isLast = offset + sliceLen >= payload.length;

    const packet = new Uint8Array(BLE_CHUNK_HEADER_SIZE + sliceLen);
    packet[0] = BLE_CHUNK_MAGIC_0;
    packet[1] = BLE_CHUNK_VERSION;
    packet[2] =
      (seq & BLE_CHUNK_SEQ_MASK) |
      (isFirst ? BLE_CHUNK_FLAG_START : 0) |
      (isLast ? BLE_CHUNK_FLAG_END : 0);
    packet.set(payload.subarray(offset, offset + sliceLen), BLE_CHUNK_HEADER_SIZE);

    packets.push(packet);
    offset += sliceLen;
    seq = (seq + 1) & BLE_CHUNK_SEQ_MASK;
  }

  return packets;
}

/** Reassembles multi-packet ESP32 BLE notifications into complete payload buffers. */
export class BleChunkReassembler {
  private chunks: Uint8Array[] = [];
  private totalBytes = 0;
  private nextSeq = 0;
  private active = false;

  reset(): void {
    this.chunks = [];
    this.totalBytes = 0;
    this.nextSeq = 0;
    this.active = false;
  }

  feed(bytes: Uint8Array): Uint8Array | null {
    if (bytes.length === 0) return null;

    if (
      bytes.length >= BLE_CHUNK_HEADER_SIZE + 1 &&
      bytes[0] === BLE_CHUNK_MAGIC_0 &&
      bytes[1] === BLE_CHUNK_VERSION
    ) {
      const flags = bytes[2]!;
      const seq = flags & BLE_CHUNK_SEQ_MASK;
      const slice = bytes.subarray(BLE_CHUNK_HEADER_SIZE);

      if ((flags & BLE_CHUNK_FLAG_START) !== 0) {
        this.reset();
        this.active = true;
      }

      if (
        !this.active ||
        seq !== this.nextSeq ||
        this.totalBytes + slice.length > BLE_MAX_RX_BYTES
      ) {
        this.reset();

        return null;
      }

      // Copy slice out of the OS GATT DataView buffer before later notifications overwrite it.
      this.chunks.push(new Uint8Array(slice));
      this.totalBytes += slice.length;
      this.nextSeq = (this.nextSeq + 1) & BLE_CHUNK_SEQ_MASK;

      if ((flags & BLE_CHUNK_FLAG_END) === 0) return null;

      const assembled = new Uint8Array(this.totalBytes);
      let cursor = 0;

      for (const chunk of this.chunks) {
        assembled.set(chunk, cursor);
        cursor += chunk.length;
      }

      this.reset();

      return assembled;
    }

    this.reset();

    return bytes;
  }
}

function normalizeManagedPin(rawPin: string): string | null {
  if (!/^(0|[1-9]\d{0,2})$/.test(rawPin)) return null;

  const pin = Number(rawPin);

  return Number.isInteger(pin) && pin >= 0 && pin <= 127 ? String(pin) : null;
}

function readPinValue(value: DecodedJson): number | null {
  if (!isJsonFiniteNumber(value)) return null;

  return Math.min(ANALOG_MAX, Math.max(0, Math.round(value)));
}

function readBooleanFlag(value: DecodedJson): boolean | null {
  if (value === true || value === 1) return true;

  if (value === false || value === 0) return false;

  return null;
}

function readPinStates(value: DecodedJson) {
  if (!isJsonRecord(value)) return {};

  const entries: Array<[string, boolean]> = [];

  for (const [rawPin, rawState] of Object.entries(value)) {
    const pin = normalizeManagedPin(rawPin);
    const state = readBooleanFlag(rawState ?? null);

    if (pin !== null && state !== null) entries.push([pin, state]);
  }

  return Object.fromEntries(entries);
}

function readPinNumbers(value: DecodedJson, mode: "analog" | "timers" | "resolutions") {
  if (!isJsonRecord(value)) return {};

  const entries: Array<[string, number]> = [];

  for (const [rawPin, rawValue] of Object.entries(value)) {
    const pin = normalizeManagedPin(rawPin);

    if (pin === null || rawValue === undefined || !isJsonFiniteNumber(rawValue)) continue;

    if (mode === "resolutions") {
      if (rawValue >= 8 && rawValue <= 12) entries.push([pin, Math.round(rawValue)]);

      continue;
    }

    const clamped = readPinValue(rawValue);

    if (clamped !== null) {
      entries.push([pin, mode === "timers" ? Math.ceil(clamped) : clamped]);
    }
  }

  return Object.fromEntries(entries);
}

function readAuxNodes(value: DecodedJson): BleAuxNodeStatus[] {
  if (!Array.isArray(value)) return [];

  const nodes: BleAuxNodeStatus[] = [];

  for (const entry of value) {
    if (!isJsonRecord(entry) || !isJsonFiniteNumber(entry["id"] ?? null)) continue;

    const id = Math.round(entry["id"] as number);

    if (id >= 1 && id <= 16) nodes.push({ id, online: Boolean(entry["online"]) });
  }

  return nodes;
}

function readPinUpdateNotification(data: JsonRecord): BlePinUpdateNotification | null {
  const pin = normalizeManagedPin(String(data["pin"] ?? ""));

  if (pin === null) return null;

  const value = readPinValue(data["value"] ?? null);
  const rawResolution = data["resolution"] ?? null;

  const resolution =
    isJsonFiniteNumber(rawResolution) && rawResolution >= 8 && rawResolution <= 12
      ? Math.round(rawResolution)
      : null;

  let state: boolean | null = null;

  if (data["state"] !== undefined) {
    state =
      data["state"] === 1 || data["state"] === true
        ? true
        : data["state"] === 0 || data["state"] === false
          ? false
          : null;
  } else if (value !== null) {
    state = value > 0;
  }

  return { kind: "pin_update", pin, state, value, resolution };
}

/** Parses a complete assembled BLE v2 binary or legacy JSON payload into a typed notification union. */
export function readBleNotification(bytes: Uint8Array): BleStateNotification | null {
  if (bytes.length > 0 && isV2UplinkOpcode(bytes[0]!)) {
    const frame = decodeV2UplinkFrame(bytes);

    if (!frame) return null;

    if (frame.kind === "pin_update") {
      return {
        kind: "pin_update",
        pin: frame.pinId,
        state: frame.state,
        value: frame.value ?? null,
        resolution: frame.resolution ?? null,
      };
    }

    if (frame.kind === "command_ack") {
      return { kind: "ack", accepted: frame.ok };
    }

    if (frame.kind === "aux_node_ack") {
      return { kind: "aux_node_ack", action: frame.action, id: frame.nodeId };
    }

    if (frame.kind === "state_sync") {
      return {
        kind: "state_sync",
        states: frame.states,
        values: frame.values,
        resolutions: frame.resolutions,
        timers: frame.timers,
        nodes: frame.nodes.map((n) => ({ id: n.id, online: n.online })),
      };
    }

    return null;
  }

  let message: DecodedJson;

  try {
    const parsed: DecodedJson = JSON.parse(decoder.decode(bytes));
    message = parsed;
  } catch {
    return null;
  }

  if (!isJsonRecord(message)) return null;

  if (message["type"] === "ble_ack") {
    return { kind: "ack", accepted: message["accepted"] !== false };
  }

  if (message["type"] === "aux_node_ack") {
    const id = isJsonFiniteNumber(message["id"] ?? null) ? Math.round(message["id"] as number) : null;

    return {
      kind: "aux_node_ack",
      action: message["action"] === "delete" ? "delete" : "upsert",
      id,
    };
  }

  if (
    message["type"] === undefined ||
    message["type"] === "pin_update" ||
    message["type"] === "command_ack"
  ) {
    if (message["state"] === undefined && message["value"] === undefined) return null;

    return readPinUpdateNotification(message);
  }

  if (message["type"] !== "state_sync") return null;

  return {
    kind: "state_sync",
    states: readPinStates(message["states"] ?? null),
    values: readPinNumbers(message["values"] ?? null, "analog"),
    resolutions: readPinNumbers(message["resolutions"] ?? null, "resolutions"),
    timers: readPinNumbers(message["timers"] ?? null, "timers"),
    nodes: readAuxNodes(message["nodes"] ?? null),
  };
}
