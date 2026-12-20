import type { Segment } from "@/features/iot/hooks/store/types";

export const SENSOR_TELEMETRY_UPDATED_EVENT = "home-control:sensor-analytics:telemetry";
export const SENSOR_TELEMETRY_MAX_AGE_MS = 90_000;

export interface SensorTelemetryReading {
  value: number;
  at: number;
}

interface SensorTelemetryUpdateDetail {
  pins: string[];
  at: number;
}

type AnalogInputSegment = Pick<Segment, "pin" | "type" | "isVirtual">;

const liveReadings = new Map<string, SensorTelemetryReading>();

function notifySensorTelemetryUpdated(pins: string[], at: number): void {
  if (pins.length === 0 || typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent<SensorTelemetryUpdateDetail>(SENSOR_TELEMETRY_UPDATED_EVENT, {
      detail: { pins, at },
    }),
  );
}

function storeReading(pin: string, value: number, at: number): boolean {
  if (!pin.trim() || !Number.isFinite(value) || !Number.isFinite(at)) return false;

  liveReadings.set(pin, { value, at });

  return true;
}

/** Record one confirmed wire reading for a configured physical analog-input segment. */
export function recordAnalogInputTelemetryValue(
  segment: AnalogInputSegment | undefined,
  value: number | undefined,
  at = Date.now(),
): void {
  if (!segment || segment.type !== "analog_input" || segment.isVirtual || value === undefined) {
    return;
  }

  if (storeReading(segment.pin, value, at)) {
    notifySensorTelemetryUpdated([segment.pin], at);
  }
}

/** Record a state-sync snapshot without emitting one UI event per sensor. */
export function recordAnalogInputTelemetry(
  segments: readonly AnalogInputSegment[],
  values: Readonly<Record<string, number>> | undefined,
  at = Date.now(),
): void {
  if (!values) return;

  const updatedPins: string[] = [];

  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];

    if (segment.type !== "analog_input" || segment.isVirtual) continue;

    const value = values[segment.pin];

    if (value !== undefined && storeReading(segment.pin, value, at)) {
      updatedPins.push(segment.pin);
    }
  }

  notifySensorTelemetryUpdated(updatedPins, at);
}

/** Snapshot all currently fresh physical analog-input readings. */
export function getSensorTelemetrySnapshot(
  now = Date.now(),
): Record<string, SensorTelemetryReading> {
  const snapshot: Record<string, SensorTelemetryReading> = {};

  for (const [pin, reading] of liveReadings) {
    const age = now - reading.at;

    if (age >= 0 && age <= SENSOR_TELEMETRY_MAX_AGE_MS) {
      snapshot[pin] = reading;
    }
  }

  return snapshot;
}
