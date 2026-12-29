/**
 * @file features/iot/services/mqtt/wireV2/wireV2Primitives.ts
 * @description Shared Wire v2 constants, pre-built control frames, pin-string
 * table and little-endian read/write primitives.
 */

import { GENERATED_MQTT_OPCODES } from "../protocol.generated";
import type { V2PinOrigin } from "./wireV2Types";

export const textEncoder = new TextEncoder();

// Pre-computed pin string table (0..255) to eliminate per-packet String allocations.
export const V2_PIN_ID_STRINGS: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  String(i),
);

// Pre-allocated immutable 1-byte control frames.
export const V2_SYNC_REQ_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_SYNC_REQ]);
export const V2_PRESENCE_ON_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_PRESENCE_ON]);
export const V2_PRESENCE_OFF_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_PRESENCE_OFF]);
export const V2_PING_FRAME = new Uint8Array([GENERATED_MQTT_OPCODES.V2_PING]);

export const ORIGIN_BY_CODE: readonly V2PinOrigin[] = [
  "local",
  "dashboard",
  "automation",
  "physical_input",
  "cloudflare",
];

export function clampU16Timer(timer?: number): number {
  if (timer === undefined || !Number.isFinite(timer) || timer <= 0) return 0;

  return Math.min(65535, Math.round(timer));
}

export function writeU16LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

export function readU16LE(buf: Uint8Array, offset: number): number {
  return buf[offset]! | (buf[offset + 1]! << 8);
}
