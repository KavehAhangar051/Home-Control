import { isJsonNumber, isJsonObject } from "@/lib/json";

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
const SENSOR_SAMPLE_INTERVAL_MS = 30_000;
const SENSOR_FRESHNESS_LIVE_MS = SENSOR_SAMPLE_INTERVAL_MS * 3;
const SENSOR_FRESHNESS_STALE_MS = 5 * 60 * 1000;

/** Minimum share of the range span a change must reach before it counts as a trend. */
const SENSOR_TREND_EPSILON_RATIO = 0.02;
const SENSOR_TREND_MIN_POINTS = 3;

function isSensorHistoryPoint(point: unknown): point is SensorHistoryPoint {
  if (!isJsonObject(point)) return false;

  return isJsonNumber(point["at"]) && isJsonNumber(point["value"]);
}

function normalizePointList(
  rawPoints: readonly unknown[],
  oldestAllowed: number,
  maxAllowed: number,
): SensorHistoryPoint[] {
  const points: SensorHistoryPoint[] = [];
  let isSorted = true;
  let prevAt = -Infinity;

  for (let i = 0; i < rawPoints.length; i++) {
    const candidate = rawPoints[i];

    if (!isSensorHistoryPoint(candidate)) continue;
    const at = candidate.at;

    if (at < oldestAllowed || at > maxAllowed) continue;

    if (at < prevAt) isSorted = false;
    prevAt = at;
    points.push(candidate);
  }

  if (!isSorted && points.length > 1) {
    points.sort((left, right) => left.at - right.at);
  }

  if (points.length > SENSOR_HISTORY_MAX_POINTS) {
    return points.slice(points.length - SENSOR_HISTORY_MAX_POINTS);
  }

  return points;
}

/** Parses browser-persisted JSON at the storage boundary and drops malformed samples. */
export function parseStoredSensorHistory(serialized: string) {
  const parsed: unknown = JSON.parse(serialized);

  if (!isJsonObject(parsed)) return {};

  const now = Date.now();
  const oldestAllowed = now - SENSOR_HISTORY_MAX_AGE_MS;
  const maxAllowed = now + 60_000;
  const normalized: SensorHistory = {};

  for (const sensorId in parsed) {
    if (!Object.hasOwn(parsed, sensorId) || !sensorId.trim()) continue;
    const rawPoints = parsed[sensorId];

    if (!Array.isArray(rawPoints)) continue;
    const points = normalizePointList(rawPoints, oldestAllowed, maxAllowed);

    if (points.length > 0) normalized[sensorId] = points;
  }

  return normalized;
}

/** Validates, sorts, expires and bounds already-parsed sensor samples. */
export function normalizeSensorHistory(input: SensorHistory | null | undefined, now = Date.now()) {
  if (input == null || Array.isArray(input)) return {};

  const normalized: SensorHistory = {};
  const oldestAllowed = now - SENSOR_HISTORY_MAX_AGE_MS;
  const maxAllowed = now + 60_000;

  for (const sensorId in input) {
    if (!Object.hasOwn(input, sensorId) || !sensorId.trim()) continue;
    const rawPoints = input[sensorId];

    if (!Array.isArray(rawPoints)) continue;
    const points = normalizePointList(rawPoints, oldestAllowed, maxAllowed);

    if (points.length > 0) normalized[sensorId] = points;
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
  const current = history[sensorId];

  if (!current || current.length === 0) {
    return { ...history, [sensorId]: [{ at, value }] };
  }

  const len = current.length;
  const lastPoint = current[len - 1];

  if (!lastPoint || at <= lastPoint.at) return history;

  const oldestAllowed = at - SENSOR_HISTORY_MAX_AGE_MS;
  let firstKeep = -1;
  let hasExpiredAfterKeep = false;

  for (let i = 0; i < len; i++) {
    const sample = current[i];
    if (!sample) continue;
    if (sample.at >= oldestAllowed) {
      if (firstKeep === -1) firstKeep = i;
    } else if (firstKeep !== -1) {
      hasExpiredAfterKeep = true;
      break;
    }
  }

  if (firstKeep === -1) {
    return { ...history, [sensorId]: [{ at, value }] };
  }

  if (!hasExpiredAfterKeep) {
    const minStart = len - (SENSOR_HISTORY_MAX_POINTS - 1);
    const keepStart = firstKeep > minStart ? firstKeep : minStart;
    const next = current.slice(keepStart);
    next.push({ at, value });

    return { ...history, [sensorId]: next };
  }

  const retained: SensorHistoryPoint[] = [];

  for (let i = firstKeep; i < len; i++) {
    const point = current[i];

    if (point && point.at >= oldestAllowed) retained.push(point);
  }

  retained.push({ at, value });

  return {
    ...history,
    [sensorId]:
      retained.length > SENSOR_HISTORY_MAX_POINTS
        ? retained.slice(retained.length - SENSOR_HISTORY_MAX_POINTS)
        : retained,
  };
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
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  let total = 0;
  let latest = 0;

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point) continue;
    const value = point.value;

    if (!Number.isFinite(point.at) || !Number.isFinite(value)) continue;

    if (value < min) min = value;

    if (value > max) max = value;
    total += value;
    latest = value;
    count++;
  }

  if (count === 0) return null;

  return {
    count,
    min,
    max,
    average: total / count,
    latest,
  };
}

export type SensorFreshnessState = "live" | "stale" | "frozen" | "empty";

export interface SensorFreshness {
  state: SensorFreshnessState;
  /** Milliseconds since the newest sample, or null when there is no history. */
  ageMs: number | null;
  lastAt: number | null;
}

function buildFreshness(newestAt: number, now: number): SensorFreshness {
  const diff = now - newestAt;
  const ageMs = diff > 0 ? diff : 0;

  const state: SensorFreshnessState =
    ageMs <= SENSOR_FRESHNESS_LIVE_MS
      ? "live"
      : ageMs <= SENSOR_FRESHNESS_STALE_MS
        ? "stale"
        : "frozen";

  return { state, ageMs, lastAt: newestAt };
}

/** Builds freshness from a newest valid sample timestamp already found in a caller's scan. */
export function getSensorFreshnessFromTimestamp(
  newestAt: number | null,
  now = Date.now(),
): SensorFreshness {
  if (newestAt === null || !Number.isFinite(newestAt)) {
    return { state: "empty", ageMs: null, lastAt: null };
  }

  return buildFreshness(newestAt, now);
}

/**
 * Classifies how current the newest sample is, so the UI can distinguish a
 * genuinely stable reading from a sensor that simply stopped reporting.
 */
export function getSensorFreshness(
  points: readonly SensorHistoryPoint[],
  now = Date.now(),
): SensorFreshness {
  let newestAt = -Infinity;
  let found = false;

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point) continue;
    const at = point.at;

    if (!Number.isFinite(at) || !Number.isFinite(point.value)) continue;

    if (!found || at > newestAt) {
      newestAt = at;
      found = true;
    }
  }

  return getSensorFreshnessFromTimestamp(found ? newestAt : null, now);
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

function buildTrendFromStats(
  count: number,
  minValue: number,
  maxValue: number,
  firstAt: number,
  firstValue: number,
  lastAt: number,
  lastValue: number,
): SensorTrend | null {
  if (count < SENSOR_TREND_MIN_POINTS) return null;

  const spanMs = lastAt - firstAt;

  if (spanMs <= 0) return null;

  const delta = lastValue - firstValue;
  const valueSpan = maxValue - minValue;
  const scaledEpsilon = valueSpan * SENSOR_TREND_EPSILON_RATIO;
  const epsilon = scaledEpsilon > Number.EPSILON ? scaledEpsilon : Number.EPSILON;

  const direction: SensorTrendDirection =
    Math.abs(delta) < epsilon ? "flat" : delta > 0 ? "rising" : "falling";

  const perHour = direction === "flat" ? 0 : delta * (3_600_000 / spanMs);

  return {
    direction,
    delta,
    perHour,
    spanMs,
    firstValue,
    lastValue,
  };
}

/**
 * Reports the net direction and rate of change across the window in the
 * sensor's own display unit. A change smaller than a fraction of the window's
 * own value span is reported as flat to avoid reacting to sensor noise.
 */
export function getSensorTrend(points: readonly SensorHistoryPoint[]): SensorTrend | null {
  let count = 0;
  let minValue = Infinity;
  let maxValue = -Infinity;
  let firstAt = Infinity;
  let firstValue = 0;
  let lastAt = -Infinity;
  let lastValue = 0;

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point) continue;
    const at = point.at;
    const value = point.value;

    if (!Number.isFinite(at) || !Number.isFinite(value)) continue;

    if (value < minValue) minValue = value;

    if (value > maxValue) maxValue = value;

    // Strict `<` matches stable sort's first occurrence; `>=` matches stable sort's last occurrence.
    if (at < firstAt) {
      firstAt = at;
      firstValue = value;
    }

    if (at >= lastAt) {
      lastAt = at;
      lastValue = value;
    }

    count++;
  }

  return buildTrendFromStats(count, minValue, maxValue, firstAt, firstValue, lastAt, lastValue);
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
  let count = 0;
  let minValue = Infinity;
  let maxValue = -Infinity;
  let total = 0;
  let latestInputValue = 0;
  let firstAt = Infinity;
  let firstValue = 0;
  let lastAt = -Infinity;
  let lastValue = 0;

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point) continue;
    const at = point.at;
    const value = point.value;

    if (!Number.isFinite(at) || !Number.isFinite(value)) continue;

    if (value < minValue) minValue = value;

    if (value > maxValue) maxValue = value;
    total += value;
    latestInputValue = value;

    if (at < firstAt) {
      firstAt = at;
      firstValue = value;
    }

    if (at >= lastAt) {
      lastAt = at;
      lastValue = value;
    }

    count++;
  }

  if (count === 0) {
    return {
      statistics: null,
      freshness: { state: "empty", ageMs: null, lastAt: null },
      trend: null,
    };
  }

  return {
    statistics: {
      count,
      min: minValue,
      max: maxValue,
      average: total / count,
      latest: latestInputValue,
    },
    freshness: buildFreshness(lastAt, now),
    trend: buildTrendFromStats(count, minValue, maxValue, firstAt, firstValue, lastAt, lastValue),
  };
}

export const DEFAULT_CHART_MAX_POINTS = 160;

/**
 * Peak-and-valley preserving Min/Max bucketing downsampler.
 * Keeps the first and last samples verbatim and preserves both the minimum and maximum
 * reading within every interior bucket in chronological order so spikes and troughs
 * stay visually identical to the full series while keeping SVG/DOM lightweight at 60FPS.
 */
export function downsampleSensorPoints(
  points: readonly SensorHistoryPoint[],
  maxPoints = DEFAULT_CHART_MAX_POINTS,
): readonly SensorHistoryPoint[] {
  const len = points.length;
  const safeMax = Math.max(4, Math.floor(maxPoints));

  if (len <= safeMax) return points;

  const firstPoint = points[0];
  const lastPoint = points[len - 1];
  if (!firstPoint || !lastPoint) return points;

  const interiorCount = len - 2;
  const bucketCount = Math.max(1, Math.floor((safeMax - 2) / 2));
  const bucketSize = interiorCount / bucketCount;
  const result: SensorHistoryPoint[] = [firstPoint];

  for (let b = 0; b < bucketCount; b += 1) {
    const start = 1 + Math.floor(b * bucketSize);
    const end = Math.min(len - 1, 1 + Math.floor((b + 1) * bucketSize));

    if (start >= end) continue;

    const startPoint = points[start];
    if (!startPoint) continue;

    let minIdx = start;
    let maxIdx = start;
    let minVal = startPoint.value;
    let maxVal = minVal;

    for (let i = start + 1; i < end; i += 1) {
      const sample = points[i];
      if (!sample) continue;
      const val = sample.value;

      if (val < minVal) {
        minVal = val;
        minIdx = i;
      } else if (val > maxVal) {
        maxVal = val;
        maxIdx = i;
      }
    }

    const minPoint = points[minIdx];
    const maxPoint = points[maxIdx];
    if (!minPoint || !maxPoint) continue;

    if (minIdx === maxIdx) {
      result.push(minPoint);
    } else if (minIdx < maxIdx) {
      result.push(minPoint, maxPoint);
    } else {
      result.push(maxPoint, minPoint);
    }
  }

  result.push(lastPoint);

  return result;
}
