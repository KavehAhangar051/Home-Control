export interface SensorHistoryPoint {
  at: number;
  value: number;
}

export type SensorHistory = Record<string, SensorHistoryPoint[]>;

export const SENSOR_HISTORY_STORAGE_KEY = "home-control:sensor-analytics:v1";
export const SENSOR_HISTORY_UPDATED_EVENT = "home-control:sensor-analytics:updated";
const SENSOR_HISTORY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const SENSOR_HISTORY_MAX_POINTS = 2880;

/**
 * Recorder samples every 30s; a reading is considered live for a small grace
 * multiple of that cadence, stale for a few minutes, and frozen beyond that.
 */
export const SENSOR_SAMPLE_INTERVAL_MS = 30_000;
const SENSOR_FRESHNESS_LIVE_MS = SENSOR_SAMPLE_INTERVAL_MS * 3;
const SENSOR_FRESHNESS_STALE_MS = 5 * 60 * 1000;

/** Minimum share of the range span a change must reach before it counts as a trend. */
const SENSOR_TREND_EPSILON_RATIO = 0.02;
const SENSOR_TREND_MIN_POINTS = 3;

function isSensorHistoryPoint(point: unknown): point is SensorHistoryPoint {
  if (typeof point !== "object" || point === null || Array.isArray(point)) return false;

  if (!("at" in point) || !("value" in point)) return false;

  return (
    typeof point.at === "number" &&
    Number.isFinite(point.at) &&
    typeof point.value === "number" &&
    Number.isFinite(point.value)
  );
}

function isNonArrayObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses browser-persisted JSON at the storage boundary and drops malformed samples. */
export function parseStoredSensorHistory(serialized: string) {
  const parsed: unknown = JSON.parse(serialized);

  if (!isNonArrayObject(parsed)) return {};

  const history: SensorHistory = {};

  for (const [sensorId, rawPoints] of Object.entries(parsed)) {
    if (!sensorId.trim() || !Array.isArray(rawPoints)) continue;
    history[sensorId] = rawPoints.filter(isSensorHistoryPoint);
  }

  return normalizeSensorHistory(history);
}

/** Validates, sorts, expires and bounds already-parsed sensor samples. */
export function normalizeSensorHistory(input: SensorHistory | null | undefined, now = Date.now()) {
  if (input == null || Array.isArray(input)) return {};

  const normalized: SensorHistory = {};
  const oldestAllowed = now - SENSOR_HISTORY_MAX_AGE_MS;

  for (const [sensorId, rawPoints] of Object.entries(input)) {
    if (!sensorId.trim() || !Array.isArray(rawPoints)) continue;

    const points = rawPoints
      .filter(isSensorHistoryPoint)
      .filter((point) => point.at >= oldestAllowed && point.at <= now + 60_000)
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
) {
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
export function getSensorStatistics(
  points: readonly SensorHistoryPoint[],
): SensorStatistics | null {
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

  return {
    count: valid.length,
    min,
    max,
    average: total / valid.length,
    latest: valid[valid.length - 1].value,
  };
}

export type SensorFreshnessState = "live" | "stale" | "frozen" | "empty";

export interface SensorFreshness {
  state: SensorFreshnessState;
  /** Milliseconds since the newest sample, or null when there is no history. */
  ageMs: number | null;
  lastAt: number | null;
}

/**
 * Classifies how current the newest sample is, so the UI can distinguish a
 * genuinely stable reading from a sensor that simply stopped reporting.
 */
export function getSensorFreshness(
  points: readonly SensorHistoryPoint[],
  now = Date.now(),
): SensorFreshness {
  let newest: SensorHistoryPoint | null = null;

  for (const point of points) {
    if (!Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    if (newest === null || point.at > newest.at) newest = point;
  }

  if (newest === null) return { state: "empty", ageMs: null, lastAt: null };

  const ageMs = Math.max(0, now - newest.at);
  const state: SensorFreshnessState =
    ageMs <= SENSOR_FRESHNESS_LIVE_MS
      ? "live"
      : ageMs <= SENSOR_FRESHNESS_STALE_MS
        ? "stale"
        : "frozen";

  return { state, ageMs, lastAt: newest.at };
}

export type SensorTrendDirection = "rising" | "falling" | "flat";

export interface SensorTrend {
  direction: SensorTrendDirection;
  /** Signed change between the first and last sample of the window. */
  delta: number;
  /** Change per hour across the window, 0 when the span is too short to measure. */
  perHour: number;
  spanMs: number;
  firstValue: number;
  lastValue: number;
}

/**
 * Reports the net direction and rate of change across the window in the
 * sensor's own display unit. A change smaller than a fraction of the window's
 * own value span is reported as flat to avoid reacting to sensor noise.
 */
export function getSensorTrend(points: readonly SensorHistoryPoint[]): SensorTrend | null {
  const valid = points
    .filter((point) => Number.isFinite(point.at) && Number.isFinite(point.value))
    .sort((left, right) => left.at - right.at);

  if (valid.length < SENSOR_TREND_MIN_POINTS) return null;

  const first = valid[0];
  const last = valid[valid.length - 1];
  const delta = last.value - first.value;
  const spanMs = last.at - first.at;

  if (spanMs <= 0) return null;

  let min = Infinity;
  let max = -Infinity;

  for (const point of valid) {
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
  }

  const valueSpan = max - min;
  const epsilon = Math.max(valueSpan * SENSOR_TREND_EPSILON_RATIO, Number.EPSILON);
  const direction: SensorTrendDirection =
    Math.abs(delta) < epsilon ? "flat" : delta > 0 ? "rising" : "falling";

  const perHour = direction === "flat" ? 0 : (delta / spanMs) * 3_600_000;

  return {
    direction,
    delta,
    perHour,
    spanMs,
    firstValue: first.value,
    lastValue: last.value,
  };
}

export interface SensorRangeSummary {
  statistics: SensorStatistics | null;
  freshness: SensorFreshness;
  trend: SensorTrend | null;
}

/** Bundles the three derivations a sensor card needs for one range in a single pass. */
export function getRangeSummary(
  points: readonly SensorHistoryPoint[],
  now = Date.now(),
): SensorRangeSummary {
  return {
    statistics: getSensorStatistics(points),
    freshness: getSensorFreshness(points, now),
    trend: getSensorTrend(points),
  };
}
