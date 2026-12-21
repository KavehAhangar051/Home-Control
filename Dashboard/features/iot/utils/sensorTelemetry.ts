export const SENSOR_TELEMETRY_UPDATED_EVENT = "home-control:sensor-telemetry-updated";

export interface SensorTelemetryReading {
  value: number;
  at: number;
}

interface SegmentLike {
  type?: string | null;
  isVirtual?: boolean;
  pin?: string | null;
}

const telemetryByPin = new Map<string, SensorTelemetryReading>();

function emitTelemetryUpdated(): void {
  if (typeof window === "undefined") return;

  window.dispatchEvent(new CustomEvent(SENSOR_TELEMETRY_UPDATED_EVENT));
}

function isTrackableAnalogInput(segment: SegmentLike | null | undefined): segment is SegmentLike & {
  pin: string;
} {
  return (
    Boolean(segment) &&
    segment?.type === "analog_input" &&
    !segment.isVirtual &&
    typeof segment.pin === "string" &&
    segment.pin.trim().length > 0
  );
}

export function recordAnalogInputTelemetryValue(
  segment: SegmentLike | null | undefined,
  value: number | undefined,
  at = Date.now(),
): void {
  if (!isTrackableAnalogInput(segment) || value === undefined || !Number.isFinite(value)) return;

  const pin = segment.pin.trim();
  telemetryByPin.set(pin, { value, at });
  emitTelemetryUpdated();
}

export function recordAnalogInputTelemetry(
  segments: ReadonlyArray<SegmentLike> | undefined,
  values: Readonly<Record<string, number>> | undefined,
  at = Date.now(),
): void {
  if (!segments || !values) return;

  let updated = false;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!isTrackableAnalogInput(segment)) continue;

    const pin = segment.pin.trim();

    if (!Object.hasOwn(values, pin)) continue;

    const value = values[pin];

    if (!Number.isFinite(value)) continue;

    telemetryByPin.set(pin, { value, at });
    updated = true;
  }

  if (updated) {
    emitTelemetryUpdated();
  }
}

export function getSensorTelemetrySnapshot(
  _now = Date.now(),
): Record<string, SensorTelemetryReading> {
  const snapshot: Record<string, SensorTelemetryReading> = {};

  for (const [pin, reading] of telemetryByPin) {
    snapshot[pin] = reading;
  }

  return snapshot;
}
