import {
  getRangeSummary,
  getSensorFreshness,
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
  const points24h: SensorHistoryPoint[] = [];

  for (let i = 0; i < selectedPoints.length; i += 1) {
    const point = selectedPoints[i];

    if (point.at >= windowStart) {
      chartPoints.push(point);
    }

    if (point.at >= dayCutoff) {
      points24h.push(point);
    }
  }

  const rangeSummary = getRangeSummary(chartPoints, nowMs);
  const statistics24h = summarize ? summarize(points24h) : getSensorStatistics(points24h);
  const freshness = getSensorFreshness(selectedPoints, nowMs);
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
