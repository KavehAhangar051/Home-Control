/**
 * @file features/iot/services/mqtt/wireV2/wireV2Encode.ts
 * @description Encoders for Wire v2 downlink frames (pin, PWM, batch, ADC
 * and segment commands).
 */

import {
  GENERATED_MQTT_OPCODES,
  GENERATED_PROTOCOL_FLAGS,
  GENERATED_PROTOCOL_SIZES,
} from "../protocol.generated";
import {
  clampU16Timer,
  textEncoder,
  V2_PIN_ID_STRINGS,
  writeU16LE,
} from "./wireV2Primitives";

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
