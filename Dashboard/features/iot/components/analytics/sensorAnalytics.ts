export interface SensorHistoryPoint {
  at: number;
  value: number;
}

export type SensorHistory = Record<string, SensorHistoryPoint[]>;

export const SENSOR_HISTORY_STORAGE_KEY = "home-control:sensor-analytics:v1";
export const SENSOR_HISTORY_UPDATED_EVENT = "home-control:sensor-analytics:updated";
export const SENSOR_HISTORY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const SENSOR_HISTORY_MAX_POINTS = 2880;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validates, sorts, expires and bounds browser-persisted sensor samples. */
export function normalizeSensorHistory(input: unknown, now = Date.now()): SensorHistory {
  if (!isRecord(input)) return {};
  const normalized: SensorHistory = {};
  const oldestAllowed = now - SENSOR_HISTORY_MAX_AGE_MS;

  for (const [sensorId, rawPoints] of Object.entries(input)) {
    if (!sensorId.trim() || !Array.isArray(rawPoints)) continue;
    const points = rawPoints
      .filter(
        (point): point is Record<string, unknown> =>
          isRecord(point) &&
          typeof point.at === "number" &&
          Number.isFinite(point.at) &&
          point.at >= oldestAllowed &&
          point.at <= now + 60_000 &&
          typeof point.value === "number" &&
          Number.isFinite(point.value),
      )
      .map((point) => ({ at: point.at as number, value: point.value as number }))
      .sort((left, right) => left.at - right.at);

    if (points.length > 0) normalized[sensorId] = points.slice(-SENSOR_HISTORY_MAX_POINTS);
  }
  return normalized;
}

/** Appends one chronological sample while enforcing retention and storage bounds. */
export function appendSensorHistory(
  history: SensorHistory,
  sensorId: string,
  value: number,
  at = Date.now(),
): SensorHistory {
  if (!sensorId.trim() || !Number.isFinite(value) || !Number.isFinite(at)) return history;
  const current = history[sensorId] ?? [];
  if (current.length > 0 && at <= current[current.length - 1].at) return history;
  const oldestAllowed = at - SENSOR_HISTORY_MAX_AGE_MS;
  const retained = current.filter((point) => point.at >= oldestAllowed);
  return { ...history, [sensorId]: [...retained, { at, value }].slice(-SENSOR_HISTORY_MAX_POINTS) };
}

export interface SensorStatistics {
  count: number;
  min: number;
  max: number;
  average: number;
  latest: number;
}

/** Computes min, max, average and latest from finite samples in chronological order. */
export function getSensorStatistics(points: readonly SensorHistoryPoint[]): SensorStatistics | null {
  const valid = points.filter((point) => Number.isFinite(point.at) && Number.isFinite(point.value));
  if (valid.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  let total = 0;
  for (const point of valid) {
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
    total += point.value;
  }
  return { count: valid.length, min, max, average: total / valid.length, latest: valid[valid.length - 1].value };
}
