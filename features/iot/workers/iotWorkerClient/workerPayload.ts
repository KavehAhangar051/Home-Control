/**
 * @file features/iot/workers/iotWorkerClient/workerPayload.ts
 * @description Payload cloning and segment snapshot helpers for worker requests.
 */

import type { MacroSegmentSnapshot } from "../../utils/conditionValidation";

export function toSegmentSnapshots(segments: readonly MacroSegmentSnapshot[]): MacroSegmentSnapshot[] {
  const snapshots: MacroSegmentSnapshot[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg) continue;
    snapshots.push({
      ...(seg.id !== undefined ? { id: seg.id } : {}),
      pin: seg.pin,
      title: seg.title,
      type: seg.type,
      ...(seg.state !== undefined ? { state: seg.state } : {}),
      ...(seg.analogValue !== undefined ? { analogValue: seg.analogValue } : {}),
      ...(seg.pwmResolution !== undefined ? { pwmResolution: seg.pwmResolution } : {}),
      ...(seg.adcResolution !== undefined ? { adcResolution: seg.adcResolution } : {}),
      ...(seg.analogInputSource !== undefined ? { analogInputSource: seg.analogInputSource } : {}),
      ...(seg.analogInterpretation !== undefined
        ? { analogInterpretation: seg.analogInterpretation }
        : {}),
    });
  }

  return snapshots;
}

/**
 * Copies a potentially pooled or detached `mqtt.js` Buffer/Uint8Array into a
 * fresh standalone `Uint8Array` so worker transfer never throws `RangeError`.
 */
export function clonePayloadSafely(payload: Uint8Array): Uint8Array | null {
  try {
    if (!payload || typeof payload.byteLength !== "number") return null;
    const len = payload.byteLength;
    if (len < 0) return null;
    if (len === 0) return new Uint8Array(0);

    const bufferLen = payload.buffer?.byteLength ?? 0;
    const offset = payload.byteOffset ?? 0;
    if (offset < 0 || offset + len > bufferLen) return null;

    const copy = new Uint8Array(len);
    copy.set(new Uint8Array(payload.buffer, offset, len));
    return copy;
  } catch {
    return null;
  }
}

/**
 * Parses an ESP32 MQTT LWT/Status frame inside the dedicated IoT Web Worker
 * using a transferable payload copy, falling back synchronously if Workers are unavailable.
 */
