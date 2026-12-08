export interface SensorThreshold {
  min: number | null;
  max: number | null;
}

export type SensorThresholdMap = Record<string, SensorThreshold>;

export type SensorThresholdState = "normal" | "below" | "above" | "unset";

export const SENSOR_THRESHOLDS_STORAGE_KEY = "home-control:sensor-thresholds:v1";
export const SENSOR_THRESHOLDS_UPDATED_EVENT = "home-control:sensor-thresholds:updated";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function readNullableNumber(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeSensorThreshold(input: unknown): SensorThreshold {
  if (!isObject(input)) return { min: null, max: null };

  const min = readNullableNumber(input.min);
  const max = readNullableNumber(input.max);

  if (min !== null && max !== null && min > max) return { min: max, max: min };

  return { min, max };
}

export function normalizeSensorThresholdMap(input: unknown): SensorThresholdMap {
  if (!isObject(input)) return {};

  const thresholds: SensorThresholdMap = {};

  for (const [sensorId, rawThreshold] of Object.entries(input)) {
    if (!sensorId.trim()) continue;
    const threshold = normalizeSensorThreshold(rawThreshold);

    if (threshold.min !== null || threshold.max !== null) thresholds[sensorId] = threshold;
  }

  return thresholds;
}

export function parseStoredSensorThresholds(serialized: string): SensorThresholdMap {
  return normalizeSensorThresholdMap(JSON.parse(serialized));
}

export function upsertSensorThreshold(
  thresholds: SensorThresholdMap,
  sensorId: string,
  threshold: SensorThreshold,
): SensorThresholdMap {
  if (!sensorId.trim()) return thresholds;

  const normalized = normalizeSensorThreshold(threshold);
  const next = { ...thresholds };

  if (normalized.min === null && normalized.max === null) {
    delete next[sensorId];
  } else {
    next[sensorId] = normalized;
  }

  return next;
}

export function getThresholdState(value: number | null, threshold?: SensorThreshold): SensorThresholdState {
  if (value === null || threshold === undefined) return "unset";
  if (threshold.min !== null && value < threshold.min) return "below";
  if (threshold.max !== null && value > threshold.max) return "above";

  return threshold.min === null && threshold.max === null ? "unset" : "normal";
}
