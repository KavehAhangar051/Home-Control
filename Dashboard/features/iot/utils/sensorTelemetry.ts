export const SENSOR_TELEMETRY_UPDATED_EVENT = "home-control:sensor-telemetry-updated";
export const SENSOR_TELEMETRY_MAX_AGE_MS = 90_000;
const SENSOR_TELEMETRY_MAX_FUTURE_SKEW_MS = 60_000;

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
const digitalTelemetryByPin = new Map<string, SensorTelemetryReading>();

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

function isTrackableDigitalInput(
  segment: SegmentLike | null | undefined,
): segment is SegmentLike & {
  pin: string;
} {
  return (
    Boolean(segment) &&
    segment?.type === "input" &&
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
  if (
    !isTrackableAnalogInput(segment) ||
    value === undefined ||
    !Number.isFinite(value) ||
    !Number.isFinite(at)
  ) {
    return;
  }

  const pin = segment.pin.trim();
  telemetryByPin.set(pin, { value, at });
  emitTelemetryUpdated();
}

export function recordAnalogInputTelemetry(
  segments: ReadonlyArray<SegmentLike> | undefined,
  values: Readonly<Record<string, number>> | undefined,
  at = Date.now(),
): void {
  if (!segments || !values || !Number.isFinite(at)) return;

  let updated = false;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!isTrackableAnalogInput(segment)) continue;

    const pin = segment.pin.trim();

    if (!Object.hasOwn(values, pin)) continue;

    const value = values[pin];

    if (value === undefined || !Number.isFinite(value)) continue;

    telemetryByPin.set(pin, { value, at });
    updated = true;
  }

  if (updated) {
    emitTelemetryUpdated();
  }
}

export function recordDigitalInputTelemetryValue(
  segment: SegmentLike | null | undefined,
  state: boolean | undefined,
  at = Date.now(),
): void {
  if (!isTrackableDigitalInput(segment) || state === undefined || !Number.isFinite(at)) {
    return;
  }

  const pin = segment.pin.trim();
  digitalTelemetryByPin.set(pin, { value: state ? 1 : 0, at });
  emitTelemetryUpdated();
}

export function recordDigitalInputTelemetry(
  segments: ReadonlyArray<SegmentLike> | undefined,
  states: Readonly<Record<string, boolean>> | undefined,
  at = Date.now(),
): void {
  if (!segments || !states || !Number.isFinite(at)) return;

  let updated = false;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!isTrackableDigitalInput(segment)) continue;

    const pin = segment.pin.trim();

    if (!Object.hasOwn(states, pin)) continue;

    digitalTelemetryByPin.set(pin, { value: states[pin] ? 1 : 0, at });
    updated = true;
  }

  if (updated) {
    emitTelemetryUpdated();
  }
}

function readFreshSnapshot(
  map: Map<string, SensorTelemetryReading>,
  now: number,
): Record<string, SensorTelemetryReading> {
  const referenceTime = Number.isFinite(now) ? now : Date.now();
  const snapshot: Record<string, SensorTelemetryReading> = {};

  for (const [pin, reading] of map) {
    const age = referenceTime - reading.at;

    if (age > SENSOR_TELEMETRY_MAX_AGE_MS || age < -SENSOR_TELEMETRY_MAX_FUTURE_SKEW_MS) {
      map.delete(pin);
      continue;
    }

    snapshot[pin] = reading;
  }

  return snapshot;
}

export function getSensorTelemetrySnapshot(
  now = Date.now(),
): Record<string, SensorTelemetryReading> {
  return readFreshSnapshot(telemetryByPin, now);
}

export function getDigitalSensorTelemetrySnapshot(
  now = Date.now(),
): Record<string, SensorTelemetryReading> {
  return readFreshSnapshot(digitalTelemetryByPin, now);
}
