/**
 * @file features/iot/services/mqtt/messageParser/messageParserPrimitives.ts
 * @description Low-level decoding helpers shared by the MQTT message parsers.
 */

import { isJsonNumber, type JsonObject } from "@/lib/json";
import type { RawPinStateValue } from "./messageParserTypes";

export const textDecoder = new TextDecoder();

/**
 * State payloads have already passed through JSON.parse. Check only the record
 * shape here; every field consumed below keeps its own type and range guard.
 */
export function isParsedJsonObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Pre-computed pin string table for 0..255 to avoid per-packet .toString() allocations on binary 0x06 frames
const PIN_ID_STRINGS: readonly string[] = (() => {
  const table: string[] = [];

  for (let i = 0; i < 256; i++) {
    table.push(String(i));
  }

  return table;
})();

export function toBooleanPinState(value: RawPinStateValue): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

export function resolveMqttPinId(rawPin: string | number): string {
  if (isJsonNumber(rawPin)) {
    return rawPin >= 0 && rawPin < 256 && (rawPin | 0) === rawPin
      ? (PIN_ID_STRINGS[rawPin] ?? String(rawPin))
      : String(rawPin);
  }

  return rawPin;
}

export function parseOptionalNumericValue(raw: RawPinStateValue): number | undefined {
  if (!isJsonNumber(raw)) return undefined;

  if (raw <= 0) return 0;

  if (raw >= 4095) return 4095;

  const floored = raw | 0;

  return floored === raw ? raw : Math.round(raw);
}

export function parseOptionalResolution(raw: RawPinStateValue): number | undefined {
  if (!isJsonNumber(raw) || raw < 8 || raw > 12) return undefined;

  const floored = raw | 0;

  return floored === raw ? raw : Math.round(raw);
}

export function toFiniteNumber(raw: RawPinStateValue): number {
  return isJsonNumber(raw) ? raw : Number(raw);
}
