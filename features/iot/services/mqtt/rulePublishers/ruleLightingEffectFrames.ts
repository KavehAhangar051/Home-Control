/**
 * @file features/iot/services/mqtt/rulePublishers/ruleLightingEffectFrames.ts
 * @description Builders and publishers for ESP32-autonomous lighting effect
 * start/stop frames (Opcode 0x15).
 */

import {
  type LightingEffectEndBehavior,
  normalizeRuleEffectConfig,
  type RuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import { isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import { MQTT_OPCODES } from "../protocol";
import {
  GENERATED_LIGHTING_EFFECT_END_BEHAVIORS,
  GENERATED_LIGHTING_EFFECT_TYPES,
  GENERATED_PROTOCOL_BOUNDS,
  GENERATED_PROTOCOL_FLAGS,
  GENERATED_PROTOCOL_SIZES,
} from "../protocol.generated";
import { dispatchSegmentBinaryCommand, writeUint16LE } from "../segmentFrameUtils";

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
