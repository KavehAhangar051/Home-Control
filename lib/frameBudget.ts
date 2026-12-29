const FRAME_BUDGET_SAMPLE_LIMIT = 600;
const FRAME_BUDGET_MIN_SAMPLE_COUNT = 12;

export interface FrameBudgetSnapshot {
  sampleCount: number;
  refreshRateHz: number | null;
  averageFrameMs: number | null;
  p95FrameMs: number | null;
  worstFrameMs: number | null;
  droppedFrameCount: number;
  droppedFrameRatio: number;
}

const EMPTY_FRAME_BUDGET_SNAPSHOT: FrameBudgetSnapshot = {
  sampleCount: 0,
  refreshRateHz: null,
  averageFrameMs: null,
  p95FrameMs: null,
  worstFrameMs: null,
  droppedFrameCount: 0,
  droppedFrameRatio: 0,
};

function round(value: number, precision = 10): number {
  return Math.round(value * precision) / precision;
}

function sortedPercentile(sorted: Float64Array, length: number, quantile: number): number | null {
  if (length === 0) return null;

  const rawIndex = Math.ceil(length * quantile) - 1;
  const index = rawIndex < 0 ? 0 : rawIndex >= length ? length - 1 : rawIndex;

  return sorted[index] ?? null;
}

/**
 * Keeps a bounded rolling window of requestAnimationFrame deltas in a preallocated
 * Float64Array ring buffer and evaluates missed display opportunities against the
 * measured refresh cadence with zero per-snapshot array allocations.
 */
export class FrameBudgetTracker {
  private readonly samples = new Float64Array(FRAME_BUDGET_SAMPLE_LIMIT);
  private readonly sortedScratch = new Float64Array(FRAME_BUDGET_SAMPLE_LIMIT);
  private cursor = 0;
  private count = 0;
  private runningSum = 0;
  private dirty = true;
  private cachedSnapshot: FrameBudgetSnapshot = EMPTY_FRAME_BUDGET_SNAPSHOT;

  addFrameDuration(durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 1000) return;

    if (this.count === FRAME_BUDGET_SAMPLE_LIMIT) {
      this.runningSum -= this.samples[this.cursor]!;
    } else {
      this.count += 1;
    }

    this.samples[this.cursor] = durationMs;
    this.runningSum += durationMs;
    const nextCursor = this.cursor + 1;
    this.cursor = nextCursor === FRAME_BUDGET_SAMPLE_LIMIT ? 0 : nextCursor;
    this.dirty = true;
  }

  reset(): void {
    this.cursor = 0;
    this.count = 0;
    this.runningSum = 0;
    this.dirty = true;
    this.cachedSnapshot = EMPTY_FRAME_BUDGET_SNAPSHOT;
  }

  getSnapshot(): FrameBudgetSnapshot {
    if (!this.dirty) {
      return this.cachedSnapshot;
    }

    const sampleCount = this.count;

    if (sampleCount === 0) {
      this.dirty = false;
      this.cachedSnapshot = { ...EMPTY_FRAME_BUDGET_SNAPSHOT };

      return this.cachedSnapshot;
    }

    const sortedView =
      sampleCount === FRAME_BUDGET_SAMPLE_LIMIT
        ? this.sortedScratch
        : this.sortedScratch.subarray(0, sampleCount);

    sortedView.set(
      sampleCount === FRAME_BUDGET_SAMPLE_LIMIT
        ? this.samples
        : this.samples.subarray(0, sampleCount),
    );

    sortedView.sort();

    const cadenceWindowSize = sampleCount < 120 ? sampleCount : 120;
    const medianCadence = sortedPercentile(sortedView, cadenceWindowSize, 0.5) ?? 16.6667;
    const nominalFrameMs = medianCadence < 4 ? 4 : medianCadence > 34 ? 34 : medianCadence;
    const droppedThreshold = nominalFrameMs * 1.5;
    const invNominal = 1 / nominalFrameMs;

    // Binary search the sorted view for the first frame exceeding droppedThreshold.
    let lo = 0;
    let hi = sampleCount;

    while (lo < hi) {
      const mid = (lo + hi) >>> 1;

      if (sortedView[mid]! <= droppedThreshold) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }

    let droppedFrameCount = 0;

    for (let i = lo; i < sampleCount; i++) {
      const missed = Math.round(sortedView[i]! * invNominal) - 1;
      droppedFrameCount += missed > 1 ? missed : 1;
    }

    const p95 = sortedPercentile(sortedView, sampleCount, 0.95);
    const worst = sortedView[sampleCount - 1] ?? 0;

    this.cachedSnapshot = {
      sampleCount,
      refreshRateHz: sampleCount >= FRAME_BUDGET_MIN_SAMPLE_COUNT ? round(1000 * invNominal) : null,
      averageFrameMs: round(this.runningSum / sampleCount, 100),
      p95FrameMs: p95 === null ? null : round(p95, 100),
      worstFrameMs: round(worst, 100),
      droppedFrameCount,
      droppedFrameRatio: round(droppedFrameCount / sampleCount, 10000),
    };
    this.dirty = false;

    return this.cachedSnapshot;
  }
}
