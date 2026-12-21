export const DEFAULT_CHART_MAX_POINTS = 120;

export function downsampleSensorPoints<T>(points: T[], maxPoints = DEFAULT_CHART_MAX_POINTS): T[] {
  if (points.length <= maxPoints || maxPoints <= 0) return points;
  const step = points.length / maxPoints;
  const out: T[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.min(points.length - 1, Math.floor(i * step))]);
  }
  return out;
}
