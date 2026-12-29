import {
  getRangeSummary,
  getSensorFreshness,
  getSensorFreshnessFromTimestamp,
  getSensorStatistics,
  type SensorFreshness,
  type SensorHistory,
  type SensorHistoryPoint,
  type SensorStatistics,
  type SensorTrend,
} from "./sensorAnalytics";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SensorAnalyticsComputeInput {
  history: SensorHistory;
  sensorIds: readonly string[];
  selectedSensorId: string;
  rangeSeconds: number;
  nowMs: number;
}

export interface SensorAnalyticsComputeResult {
  chartPoints: SensorHistoryPoint[];
  windowStart: number;
  statistics: SensorStatistics | null;
  statistics24h: SensorStatistics | null;
  freshness: SensorFreshness;
  trend: SensorTrend | null;
  latestBySensorId: Record<string, number | null>;
}

/**
 * Computes windowed chart samples, range statistics, 24h summary, freshness, trend,
 * and per-sensor latest values in a single pure pass suitable for Web Worker execution.
 */
export function computeSensorAnalyticsSummary(
  input: SensorAnalyticsComputeInput,
  summarize?: (points: readonly SensorHistoryPoint[]) => SensorStatistics | null,
): SensorAnalyticsComputeResult {
  const { history, sensorIds, selectedSensorId, rangeSeconds, nowMs } = input;
  const windowStart = nowMs - rangeSeconds * 1000;
  const dayCutoff = nowMs - DAY_MS;
  const selectedPoints = selectedSensorId ? (history[selectedSensorId] ?? []) : [];

  const chartPoints: SensorHistoryPoint[] = [];
  const points24h: SensorHistoryPoint[] | null = summarize ? [] : null;
  let count24h = 0;
  let min24h = Infinity;
  let max24h = -Infinity;
  let total24h = 0;
  let latest24h = 0;
  let newestAt: number | null = null;

  for (let i = 0; i < selectedPoints.length; i += 1) {
    const point = selectedPoints[i];
    if (!point) continue;
    const { at, value } = point;

    if (at >= windowStart) {
      chartPoints.push(point);
    }

    if (points24h) {
      if (at >= dayCutoff) points24h.push(point);
      continue;
    }

    if (!Number.isFinite(at) || !Number.isFinite(value)) continue;

    if (at >= dayCutoff) {
      if (value < min24h) min24h = value;

      if (value > max24h) max24h = value;
      total24h += value;
      latest24h = value;
      count24h += 1;
    }

    if (newestAt === null || at > newestAt) newestAt = at;
  }

  const rangeSummary = getRangeSummary(chartPoints, nowMs);

  const statistics24h = summarize
    ? summarize(points24h ?? [])
    : count24h === 0
      ? null
      : {
          count: count24h,
          min: min24h,
          max: max24h,
          average: total24h / count24h,
          latest: latest24h,
        };

  const freshness = summarize
    ? getSensorFreshness(selectedPoints, nowMs)
    : getSensorFreshnessFromTimestamp(newestAt, nowMs);

  const latestBySensorId: Record<string, number | null> = {};

  for (let i = 0; i < sensorIds.length; i += 1) {
    const id = sensorIds[i];

    if (!id) continue;

    const sensorPoints = history[id];
    latestBySensorId[id] =
      sensorPoints && sensorPoints.length > 0
        ? ((summarize ? summarize(sensorPoints) : getSensorStatistics(sensorPoints))?.latest ??
          null)
        : null;
  }

  return {
    chartPoints,
    windowStart,
    statistics: summarize ? summarize(chartPoints) : rangeSummary.statistics,
    statistics24h,
    freshness,
    trend: rangeSummary.trend,
    latestBySensorId,
  };
}
