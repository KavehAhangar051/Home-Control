/**
 * @file features/iot/services/mqtt/wireV2/wireV2Decode.ts
 * @description Decoders and opcode guards for Wire v2 uplink frames.
 */

import {
  GENERATED_MQTT_OPCODES,
  GENERATED_PROTOCOL_FLAGS,
  GENERATED_PROTOCOL_SIZES,
} from "../protocol.generated";
import {
  ORIGIN_BY_CODE,
  readU16LE,
  V2_PIN_ID_STRINGS,
} from "./wireV2Primitives";
import type { DecodedV2Uplink } from "./wireV2Types";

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
