import type { CommandOrigin } from "@/lib/iot/types";
import { MAX_ANALOG_OUTPUT_VALUE } from "@/features/iot/utils/analogOutput";
import { getIoTStoreSnapshot } from "../storeBridge";
import { publishMqttCommand } from "./client";
import { MAX_BATCH_ACTIONS } from "./protocol";
import { encodeV2BatchSet, encodeV2PinSet, encodeV2PwmSet } from "./wireV2";

const clearSynchronizedTimer = (pinId: string) => {
  const snapshot = getIoTStoreSnapshot();

  if (!snapshot.autoOffRemaining[pinId]) return;
  const next = { ...snapshot.autoOffRemaining, [pinId]: 0 };

  snapshot.setAutoOffRemaining(next);
};

export const buildPinCommandFrame = (pinId: string, value: boolean, timer?: number): Uint8Array => {
  return encodeV2PinSet(Number(pinId) | 0, value, timer);
};

export const publishPinCommand = (
  pinId: string,
  value: boolean,
  origin: CommandOrigin,
  timer?: number,
): boolean => {
  void origin; // Metadata is not sent on the existing device protocol.
  const buf = buildPinCommandFrame(pinId, value, timer);

  const published = publishMqttCommand(
    buf,
    `Published toggle command: pin=${buf[1]} state=${value} timer=${timer}`,
  );

  if (published) clearSynchronizedTimer(pinId);

  return published;
};

/**
 * Builds the 8-byte Little-Endian Opcode `0x0A` (`SET_ANALOG_OUTPUT`) binary frame:
 * `[0x0A][pin:u8][value:u16LE (0..4095)][timerSeconds:i32LE (-1 = disabled)]`.
 */
const buildAnalogOutputCommandFrame = (
  pinId: string,
  value: number,
  timer?: number,
): Uint8Array => {
  const clampedValue = Number.isFinite(value)
    ? Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(value)))
    : 0;

  return encodeV2PwmSet(Number(pinId) | 0, clampedValue, timer);
};

export const publishAnalogOutputCommand = (
  pinId: string,
  value: number,
  origin: CommandOrigin,
  timer?: number,
): boolean => {
  void origin;
  const buf = buildAnalogOutputCommandFrame(pinId, value, timer);

  const published = publishMqttCommand(
    buf,
    `Published analog_output command: pin=${buf[1]} value=${value} timer=${timer}`,
  );

  if (published) clearSynchronizedTimer(pinId);

  return published;
};

export const buildBatchPinCommandFrame = (
  actions: Array<{ pin: string; state: boolean; timer?: number }>,
): Uint8Array | null => {
  if (actions.length === 0) return null;

  const count = Math.min(actions.length, MAX_BATCH_ACTIONS);
  const mapped: Array<{ pin: number; state: boolean; timer?: number }> = new Array(count);

  for (let i = 0; i < count; i++) {
    const action = actions[i]!;
    mapped[i] = {
      pin: Number(action.pin) | 0,
      state: action.state,
      ...(action.timer !== undefined ? { timer: action.timer } : {}),
    };
  }

  return encodeV2BatchSet(mapped);
};

export const publishBatchPinCommand = (
  actions: Array<{ pin: string; state: boolean; timer?: number }>,
  origin: CommandOrigin,
): boolean => {
  void origin;
  const buf = buildBatchPinCommandFrame(actions);

  if (!buf) return false;

  const count = buf[1];
  const published = publishMqttCommand(buf, `Published batch toggle command with ${count} actions`);

  if (published) {
    for (const action of actions.slice(0, count)) clearSynchronizedTimer(action.pin);
  }

  return published;
};
