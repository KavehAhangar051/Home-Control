/**
 * @file features/iot/components/analytics/sensorKind/sensorKindBuckets.ts
 * @description Time-bucket aggregation and gap counting for analog and digital
 * sensor history charts.
 */

import type { SensorHistoryPoint } from "../sensorAnalytics";
import type { AnalogBucket, EventBucket } from "./sensorKindTypes";

/** Aggregates analog readings into uniform time buckets for EvilCharts bar comparison view. */
export function buildAnalogAverageBuckets(
  points: readonly SensorHistoryPoint[],
  windowStart: number,
  windowSeconds: number,
  bucketCount = 12,
): AnalogBucket[] {
  const safeBuckets = Math.max(4, Math.min(18, Math.round(bucketCount)));
  const spanMs = Math.max(1000, windowSeconds * 1000);
  const bucketMs = spanMs / safeBuckets;
  const sums = new Float64Array(safeBuckets);
  const counts = new Uint32Array(safeBuckets);

  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (!point || !Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    if (point.at < windowStart || point.at > windowStart + spanMs) continue;

    const idx = Math.min(safeBuckets - 1, Math.floor((point.at - windowStart) / bucketMs));
    if (idx < 0) continue;

    sums[idx] = (sums[idx] ?? 0) + point.value;
    counts[idx] = (counts[idx] ?? 0) + 1;
  }

  return Array.from({ length: safeBuckets }, (_, idx) => {
    const count = counts[idx] ?? 0;
    const sum = sums[idx] ?? 0;
    return {
      startAt: windowStart + idx * bucketMs,
      endAt: windowStart + (idx + 1) * bucketMs,
      average: count > 0 ? Math.round((sum / count) * 100) / 100 : null,
      count,
    };
  });
}

/** Counts disconnected recording gaps longer than `gapMs` so figures stay honest about missing data. */
export function countTimelineGaps(
  points: readonly SensorHistoryPoint[],
  gapMs = 5 * 60 * 1000,
): number {
  let gaps = 0;

  for (let i = 1; i < points.length; i += 1) {
    const curr = points[i];
    const prev = points[i - 1];
    if (curr && prev && curr.at - prev.at > gapMs) gaps += 1;
  }

  return gaps;
}

/** Groups digital activation edges (`0 -> 1` or initial `1`) into uniform time buckets. */
export function buildDigitalEventBuckets(
  points: readonly SensorHistoryPoint[],
  windowStart: number,
  windowSeconds: number,
  bucketCount = 12,
): EventBucket[] {
  const safeBuckets = Math.max(4, Math.min(24, Math.round(bucketCount)));
  const spanMs = Math.max(1000, windowSeconds * 1000);
  const bucketMs = spanMs / safeBuckets;
  const buckets: EventBucket[] = Array.from({ length: safeBuckets }, (_, idx) => ({
    startAt: windowStart + idx * bucketMs,
    endAt: windowStart + (idx + 1) * bucketMs,
    count: 0,
  }));

  let prevState: boolean | null = null;

  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (!point || !Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    const isOn = point.value >= 0.5;
    const isActivation = isOn && (prevState === false || prevState === null);

    if (isActivation && point.at >= windowStart && point.at <= windowStart + spanMs) {
      const idx = Math.min(safeBuckets - 1, Math.floor((point.at - windowStart) / bucketMs));
      const bucket = buckets[idx];
      if (bucket) bucket.count += 1;
    }

    prevState = isOn;
  }

  return buckets;
}
