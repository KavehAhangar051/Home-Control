/**
 * Achaemenid Wire v2 ultra-lightweight binary codec (opcodes 0x80..0x96).
 * Shared across MQTT, Local WebSocket, and BLE with zero TextDecoder/JSON overhead.
 */

import {
  GENERATED_MQTT_OPCODES,
  GENERATED_PROTOCOL_FLAGS,
  GENERATED_PROTOCOL_SIZES,
} from "./protocol.generated";

const textEncoder = new TextEncoder();

// Pre-computed pin string table (0..255) to eliminate per-packet String allocations.
export const V2_PIN_ID_STRINGS: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  String(i),
);

// Pre-allocated immutable 1-byte control frames.
export const V2_SYNC_REQ_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_SYNC_REQ]);
export const V2_PRESENCE_ON_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_PRESENCE_ON]);
export const V2_PRESENCE_OFF_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_PRESENCE_OFF]);
export const V2_PING_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_PING]);

export type V2PinOrigin = "local" | "dashboard" | "automation" | "physical_input" | "cloudflare";

const ORIGIN_BY_CODE: readonly V2PinOrigin[] = [
  "local",
  "dashboard",
  "automation",
  "physical_input",
  "cloudflare",
];

function clampU16Timer(timer?: number): number {
  if (timer === undefined || !Number.isFinite(timer) || timer <= 0) return 0;

  return Math.min(65535, Math.round(timer));
}

function writeU16LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

function readU16LE(buf: Uint8Array, offset: number): number {
  return buf[offset]! | (buf[offset + 1]! << 8);
}

/** Maps a segment type string to the compact 2-bit v2 enum (matches PinEntry.h SegmentType). */
export function encodeV2SegmentType(type: string): 0 | 1 | 2 | 3 {
  if (type === "input") return 1;

  if (type === "analog_output" || type === "pwm_output") return 2;

  if (type === "analog_input" || type === "adc_input") return 3;

  return 0;
}

/**
 * Encodes a digital pin command:
 * - No timer (2B): `[0x80][state:1|pin:7]`
 * - Timed    (4B): `[0x81][state:1|pin:7][sec:u16LE]`
 */
export function encodeV2PinSet(pin: number, state: boolean, timer?: number): Uint8Array {
  const sec = clampU16Timer(timer);
  const packed =
    (pin & GENERATED_PROTOCOL_FLAGS.V2_PIN_MASK) |
    (state ? GENERATED_PROTOCOL_FLAGS.V2_STATE_BIT : 0);

  if (sec === 0) {
    return new Uint8Array([GENERATED_MQTT_OPCODES.V2_PIN_SET, packed]);
  }

  const buf = new Uint8Array(GENERATED_PROTOCOL_SIZES.V2_PIN_SET_TIMED_SIZE);
  buf[0] = GENERATED_MQTT_OPCODES.V2_PIN_SET_TIMED;
  buf[1] = packed;
  writeU16LE(buf, 2, sec);

  return buf;
}

/**
 * Encodes a PWM analog output command:
 * - No timer (4B): `[0x82][0|pin:7][val:u16LE]`
 * - Timed    (6B): `[0x82][1|pin:7][val:u16LE][sec:u16LE]`
 */
export function encodeV2PwmSet(pin: number, value: number, timer?: number): Uint8Array {
  const clampedVal = Number.isFinite(value) ? Math.min(4095, Math.max(0, Math.round(value))) : 0;
  const sec = clampU16Timer(timer);
  const hasTimer = sec > 0;
  const buf = new Uint8Array(
    hasTimer
      ? GENERATED_PROTOCOL_SIZES.V2_PWM_SET_TIMED_SIZE
      : GENERATED_PROTOCOL_SIZES.V2_PWM_SET_BASE_SIZE,
  );
  buf[0] = GENERATED_MQTT_OPCODES.V2_PWM_SET;
  buf[1] =
    (pin & GENERATED_PROTOCOL_FLAGS.V2_PIN_MASK) |
    (hasTimer ? GENERATED_PROTOCOL_FLAGS.V2_TIMER_BIT : 0);
  writeU16LE(buf, 2, clampedVal);

  if (hasTimer) writeU16LE(buf, 4, sec);

  return buf;
}

/**
 * Encodes a unified batch pin command:
 * - Untimed (`2 + N` B):  `[0x83][0|count:7]` + N × `[state:1|pin:7]`
 * - Timed   (`2 + 3N` B): `[0x83][1|count:7]` + N × `[state:1|pin:7][sec:u16LE]`
 */
export function encodeV2BatchSet(
  actions: ReadonlyArray<{ pin: number; state: boolean; timer?: number }>,
): Uint8Array | null {
  if (actions.length === 0) return null;

  const count = Math.min(actions.length, GENERATED_PROTOCOL_FLAGS.V2_PIN_MASK);
  let hasTimer = false;

  for (let i = 0; i < count; i++) {
    if (clampU16Timer(actions[i]!.timer) > 0) {
      hasTimer = true;
      break;
    }
  }

  const stride = hasTimer
    ? GENERATED_PROTOCOL_SIZES.V2_BATCH_TIMED_ITEM_SIZE
    : GENERATED_PROTOCOL_SIZES.V2_BATCH_ITEM_SIZE;

  const buf = new Uint8Array(GENERATED_PROTOCOL_SIZES.V2_BATCH_HEADER_SIZE + count * stride);
  buf[0] = GENERATED_MQTT_OPCODES.V2_BATCH_SET;
  buf[1] = count | (hasTimer ? GENERATED_PROTOCOL_FLAGS.V2_TIMER_BIT : 0);

  let offset = GENERATED_PROTOCOL_SIZES.V2_BATCH_HEADER_SIZE;

  for (let i = 0; i < count; i++) {
    const a = actions[i]!;
    buf[offset] =
      (a.pin & GENERATED_PROTOCOL_FLAGS.V2_PIN_MASK) |
      (a.state ? GENERATED_PROTOCOL_FLAGS.V2_STATE_BIT : 0);

    if (hasTimer) writeU16LE(buf, offset + 1, clampU16Timer(a.timer));

    offset += stride;
  }

  return buf;
}

/** Encodes a 2-byte on-demand ADC read request (`[0x87][pin:u8]`). */
export function encodeV2AdcRead(pin: number): Uint8Array {
  return new Uint8Array([GENERATED_MQTT_OPCODES.V2_ADC_READ, pin & 0xff]);
}

/** Encodes a 10 or 11-byte ADC config update frame (`0x88`). */
export function encodeV2AdcCfg(
  pin: number,
  sampleIntervalMs: number,
  deltaThreshold: number,
  highThreshold: number,
  lowThreshold: number,
  resolution?: number,
): Uint8Array {
  const hasRes = resolution !== undefined && resolution > 0;
  const buf = new Uint8Array(
    hasRes
      ? GENERATED_PROTOCOL_SIZES.ANALOG_INPUT_CONFIG_WITH_RES_SIZE
      : GENERATED_PROTOCOL_SIZES.ANALOG_INPUT_CONFIG_BASE_SIZE,
  );
  buf[0] = GENERATED_MQTT_OPCODES.V2_ADC_CFG;
  buf[1] = pin & 0xff;
  writeU16LE(buf, 2, sampleIntervalMs);
  writeU16LE(buf, 4, deltaThreshold);
  writeU16LE(buf, 6, highThreshold);
  writeU16LE(buf, 8, lowThreshold);

  if (hasRes) buf[10] = resolution & 0xff;

  return buf;
}

/** Encodes a v2 segment upsert frame (`0x89`) using a 2-bit type enum. */
export function encodeV2SegUpsert(
  pin: number,
  idBytes: Uint8Array,
  type: string,
  metaBytes?: Uint8Array,
  virtual?: { nodeId: number; remotePin: number },
): Uint8Array {
  const typeCode = encodeV2SegmentType(type);
  const idLen = Math.min(31, idBytes.length);
  const virtLen = virtual ? 2 : 0;
  const metaLen = metaBytes?.length ?? 0;
  const buf = new Uint8Array(
    GENERATED_PROTOCOL_SIZES.V2_SEG_UPSERT_HEADER_SIZE + idLen + virtLen + metaLen,
  );

  buf[0] = GENERATED_MQTT_OPCODES.V2_SEG_UPSERT;
  buf[1] =
    (pin & GENERATED_PROTOCOL_FLAGS.V2_PIN_MASK) |
    (virtual ? GENERATED_PROTOCOL_FLAGS.V2_VIRT_BIT : 0);
  buf[2] = ((typeCode & 0x03) << 6) | (idLen & 0x3f);

  let offset = GENERATED_PROTOCOL_SIZES.V2_SEG_UPSERT_HEADER_SIZE;
  buf.set(idBytes.subarray(0, idLen), offset);
  offset += idLen;

  if (virtual) {
    buf[offset++] = virtual.nodeId & 0xff;
    buf[offset++] = virtual.remotePin & 0xff;
  }

  if (metaBytes && metaLen > 0) {
    buf.set(metaBytes, offset);
  }

  return buf;
}

/** Encodes a v2 segment delete frame (`0x8A`): 2B by pin, or fallback by ID. */
export function encodeV2SegDel(id: string, pin?: number): Uint8Array {
  if (pin !== undefined && Number.isInteger(pin) && pin >= 0 && pin <= 127) {
    return new Uint8Array([GENERATED_MQTT_OPCODES.V2_SEG_DEL, pin]);
  }

  const idBytes = textEncoder.encode(id).subarray(0, 31);
  const buf = new Uint8Array(3 + idBytes.length);
  buf[0] = GENERATED_MQTT_OPCODES.V2_SEG_DEL;
  buf[1] = GENERATED_PROTOCOL_FLAGS.V2_DEL_BY_ID_SENTINEL;
  buf[2] = idBytes.length;
  buf.set(idBytes, 3);

  return buf;
}

export type DecodedV2Uplink =
  | {
      kind: "pin_update";
      pinId: string;
      state: boolean;
      origin: V2PinOrigin;
      value?: number;
      resolution?: number;
    }
  | {
      kind: "command_ack";
      pinId: string;
      ok: boolean;
      state: boolean;
      value?: number;
      resolution?: number;
    }
  | { kind: "lighting_effect"; pinId: string; active: boolean; effect: "blink" | "fade" }
  | {
      kind: "aux_node_ack";
      action: "upsert" | "delete";
      nodeId: number;
      ok: boolean;
      mac?: string;
      cap?: number;
      chip?: number;
    }
  | {
      kind: "state_sync";
      states: Record<string, boolean>;
      timers: Record<string, number>;
      values: Record<string, number>;
      resolutions: Record<string, number>;
      virtual: Record<string, { node: number; rpin: number }>;
      nodes: Array<{
        id: number;
        mac: string;
        cap: number;
        chip: number;
        name: string;
        online: boolean;
      }>;
    }
  | { kind: "ir_learned"; busId: number; encoding: 4 | 5; hex: string }
  | { kind: "pong" };

function formatMacUpper(bytes: Uint8Array, offset: number): string {
  let out = "";

  for (let i = 0; i < 6; i++) {
    if (i > 0) out += ":";
    out += bytes[offset + i]!.toString(16).padStart(2, "0").toUpperCase();
  }

  return out;
}

function formatBytesHexUpper(bytes: Uint8Array, offset: number, len: number): string {
  let out = "";

  for (let i = 0; i < len; i++) {
    out += bytes[offset + i]!.toString(16).padStart(2, "0").toUpperCase();
  }

  return out;
}

/**
 * Checks whether a raw payload byte array is an Achaemenid Wire v2 uplink frame (0x90..0x96).
 */
export function isV2UplinkOpcode(op: number): boolean {
  return op >= GENERATED_MQTT_OPCODES.V2_PIN_STATE && op <= GENERATED_MQTT_OPCODES.V2_PONG;
}

/**
 * Decodes an Achaemenid Wire v2 uplink binary frame (0x90..0x96) in O(1) with zero JSON parsing.
 */
export function decodeV2UplinkFrame(bytes: Uint8Array): DecodedV2Uplink | null {
  const len = bytes.length;

  if (len === 0) return null;

  switch (bytes[0]) {
    case GENERATED_MQTT_OPCODES.V2_PIN_STATE: {
      if (len < GENERATED_PROTOCOL_SIZES.V2_PIN_STATE_BASE_SIZE) return null;
      const b1 = bytes[1]!;
      const b2 = bytes[2]!;
      const pinId = V2_PIN_ID_STRINGS[b1 & GENERATED_PROTOCOL_FLAGS.V2_PIN_MASK]!;
      const state = (b1 & GENERATED_PROTOCOL_FLAGS.V2_STATE_BIT) !== 0;
      const origin = ORIGIN_BY_CODE[(b2 >>> 5) & 0x07] ?? "local";
      const hasVal = (b2 & GENERATED_PROTOCOL_FLAGS.V2_STATE_FLAG_HAS_VAL) !== 0;
      const res = b2 & 0x0f;

      if (hasVal) {
        if (len < GENERATED_PROTOCOL_SIZES.V2_PIN_STATE_ANALOG_SIZE) return null;

        return {
          kind: "pin_update",
          pinId,
          state,
          origin,
          value: readU16LE(bytes, 3),
          ...(res >= 8 && res <= 12 ? { resolution: res } : {}),
        };
      }

      return { kind: "pin_update", pinId, state, origin };
    }

    case GENERATED_MQTT_OPCODES.V2_CMD_ACK: {
      if (len < GENERATED_PROTOCOL_SIZES.V2_CMD_ACK_BASE_SIZE) return null;
      const b1 = bytes[1]!;
      const b2 = bytes[2]!;
      const pinId = V2_PIN_ID_STRINGS[b1 & GENERATED_PROTOCOL_FLAGS.V2_PIN_MASK]!;
      const ok = (b1 & GENERATED_PROTOCOL_FLAGS.V2_ACK_OK_BIT) !== 0;
      const state = (b2 & GENERATED_PROTOCOL_FLAGS.V2_STATE_BIT) !== 0;
      const hasVal = (b2 & 0x40) !== 0;
      const res = (b2 >>> 2) & 0x0f;

      if (hasVal) {
        if (len < GENERATED_PROTOCOL_SIZES.V2_CMD_ACK_ANALOG_SIZE) return null;

        return {
          kind: "command_ack",
          pinId,
          ok,
          state,
          value: readU16LE(bytes, 3),
          ...(res >= 8 && res <= 12 ? { resolution: res } : {}),
        };
      }

      return { kind: "command_ack", pinId, ok, state };
    }

    case GENERATED_MQTT_OPCODES.V2_FX_STATUS: {
      if (len < GENERATED_PROTOCOL_SIZES.V2_FX_STATUS_SIZE) return null;
      const flags = bytes[1]!;

      return {
        kind: "lighting_effect",
        pinId: V2_PIN_ID_STRINGS[bytes[2]!]!,
        active: (flags & GENERATED_PROTOCOL_FLAGS.V2_FX_ACTIVE_BIT) !== 0,
        effect: (flags & GENERATED_PROTOCOL_FLAGS.V2_FX_FADE_BIT) !== 0 ? "fade" : "blink",
      };
    }

    case GENERATED_MQTT_OPCODES.V2_AUX_ACK: {
      if (len < GENERATED_PROTOCOL_SIZES.V2_AUX_ACK_DELETE_SIZE) return null;
      const meta = bytes[1]!;
      const isDel = (meta & GENERATED_PROTOCOL_FLAGS.V2_AUX_ACK_DELETE_BIT) !== 0;
      const ok = (meta & GENERATED_PROTOCOL_FLAGS.V2_AUX_ACK_OK_BIT) !== 0;
      const nodeId = meta & 0x3f;

      if (isDel) {
        return { kind: "aux_node_ack", action: "delete", nodeId, ok };
      }

      if (len < GENERATED_PROTOCOL_SIZES.V2_AUX_ACK_UPSERT_SIZE) return null;

      return {
        kind: "aux_node_ack",
        action: "upsert",
        nodeId,
        ok,
        mac: formatMacUpper(bytes, 2),
        ...(bytes[8] !== undefined ? { cap: bytes[8] } : {}),
        ...(bytes[9] !== undefined ? { chip: bytes[9] } : {}),
      };
    }

    case GENERATED_MQTT_OPCODES.V2_STATE_SYNC: {
      if (len < GENERATED_PROTOCOL_SIZES.V2_STATE_SYNC_HEADER_SIZE) return null;
      const segCount = bytes[1]!;
      const nodeCount = bytes[2]!;
      let offset = GENERATED_PROTOCOL_SIZES.V2_STATE_SYNC_HEADER_SIZE;

      const states: Record<string, boolean> = {};
      const timers: Record<string, number> = {};
      const values: Record<string, number> = {};
      const resolutions: Record<string, number> = {};
      const virtual: Record<string, { node: number; rpin: number }> = {};

      for (let i = 0; i < segCount; i++) {
        if (offset + 2 > len) return null;
        const pin = bytes[offset++]!;
        const flags = bytes[offset++]!;
        const pinId = V2_PIN_ID_STRINGS[pin]!;
        const state = (flags & GENERATED_PROTOCOL_FLAGS.V2_SYNC_SEG_STATE_BIT) !== 0;
        const hasVal = (flags & GENERATED_PROTOCOL_FLAGS.V2_SYNC_SEG_HAS_VAL_BIT) !== 0;
        const hasTmr = (flags & GENERATED_PROTOCOL_FLAGS.V2_SYNC_SEG_HAS_TMR_BIT) !== 0;
        const hasVirt = (flags & GENERATED_PROTOCOL_FLAGS.V2_SYNC_SEG_HAS_VIRT_BIT) !== 0;
        const res = flags & 0x0f;

        states[pinId] = state;
        timers[pinId] = 0;

        if (res >= 8 && res <= 12) resolutions[pinId] = res;

        if (hasVal) {
          if (offset + 2 > len) return null;
          values[pinId] = readU16LE(bytes, offset);
          offset += 2;
        }

        if (hasTmr) {
          if (offset + 2 > len) return null;
          timers[pinId] = readU16LE(bytes, offset);
          offset += 2;
        }

        if (hasVirt) {
          if (offset + 2 > len) return null;
          virtual[pinId] = { node: bytes[offset]!, rpin: bytes[offset + 1]! };
          offset += 2;
        }
      }

      const nodes: Array<{
        id: number;
        mac: string;
        cap: number;
        chip: number;
        name: string;
        online: boolean;
      }> = [];

      for (let i = 0; i < nodeCount; i++) {
        if (offset + GENERATED_PROTOCOL_SIZES.V2_STATE_SYNC_NODE_SIZE > len) return null;
        const id = bytes[offset++]!;
        const meta = bytes[offset++]!;
        const cap = bytes[offset++]!;
        const mac = formatMacUpper(bytes, offset);
        offset += 6;
        nodes.push({
          id,
          mac,
          cap,
          chip: (meta >>> 4) & 0x07,
          name: "",
          online: (meta & GENERATED_PROTOCOL_FLAGS.V2_SYNC_NODE_ONLINE_BIT) !== 0,
        });
      }

      return { kind: "state_sync", states, timers, values, resolutions, virtual, nodes };
    }

    case GENERATED_MQTT_OPCODES.V2_IR_LEARNED: {
      if (len < GENERATED_PROTOCOL_SIZES.V2_IR_LEARNED_HEADER_SIZE) return null;
      const busId = bytes[1]!;
      const enc: 4 | 5 = bytes[2] === 5 ? 5 : 4;
      const rawLen = readU16LE(bytes, 3);

      if (GENERATED_PROTOCOL_SIZES.V2_IR_LEARNED_HEADER_SIZE + rawLen > len) return null;

      return {
        kind: "ir_learned",
        busId,
        encoding: enc,
        hex: formatBytesHexUpper(bytes, 5, rawLen),
      };
    }

    case GENERATED_MQTT_OPCODES.V2_PONG:
      return { kind: "pong" };

    default:
      return null;
  }
}
