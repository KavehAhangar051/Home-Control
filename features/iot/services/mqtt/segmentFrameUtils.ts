import { isBleConnected, sendBleBinaryFrame } from "../ble/client";
import { sendLocalWsBinaryFrame } from "../localWs/client";
import { publishMqttCommand } from "./client";
import {
  normalizeRuleEffectConfig,
  type RuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import { RULE_EFFECT_TRAILER_SIZE } from "./protocol";

export function dispatchSegmentBinaryCommand(buf: Uint8Array, logLabel: string): boolean {
  if (isBleConnected()) {
    void sendBleBinaryFrame(buf).then((sent) => {
      if (!sent && !sendLocalWsBinaryFrame(buf)) publishMqttCommand(buf, logLabel);
    });

    return true;
  }

  if (sendLocalWsBinaryFrame(buf)) return true;

  return publishMqttCommand(buf, logLabel);
}

export function writeUint16LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
}

export function writeInt16LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >> 8) & 0xff;
}

export function writeInt32LE(buf: Uint8Array, offset: number, value: number): void {
  const v = value | 0;
  buf[offset] = v & 0xff;
  buf[offset + 1] = (v >>> 8) & 0xff;
  buf[offset + 2] = (v >>> 16) & 0xff;
  buf[offset + 3] = (v >>> 24) & 0xff;
}

export function writeBinaryEffectTrailer(
  buf: Uint8Array,
  offset: number,
  rawEffect?: RuleEffectConfig,
): number {
  const fx = normalizeRuleEffectConfig(rawEffect, rawEffect?.effectType === "fade");
  const typeBit = fx.effectType === "fade" ? 0x01 : 0x00;
  const endBits = fx.endBehavior === "off" ? 1 : fx.endBehavior === "on" ? 2 : 0;

  writeUint16LE(buf, offset, fx.intervalMs);
  buf[offset + 2] = fx.repeatCount & 0xff;
  buf[offset + 3] = fx.minPercent & 0xff;
  buf[offset + 4] = fx.maxPercent & 0xff;
  buf[offset + 5] = typeBit | (endBits << 1);

  return offset + RULE_EFFECT_TRAILER_SIZE;
}
