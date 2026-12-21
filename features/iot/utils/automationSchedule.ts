export function isPendingTimerTimestamp(ts?: number | null): boolean {
  return typeof ts === "number" && Number.isFinite(ts) && ts > Date.now();
}
