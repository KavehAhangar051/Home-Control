export const FRAME_BUDGET_SAMPLE_LIMIT = 600;
export const FRAME_BUDGET_MIN_SAMPLE_COUNT = 12;

export interface FrameBudgetSnapshot {
  sampleCount: number;
  refreshRateHz: number | null;
  averageFrameMs: number | null;
  p95FrameMs: number | null;
  worstFrameMs: number | null;
  droppedFrameCount: number;
  droppedFrameRatio: number;
}

function round(value: number, precision = 10): number {
  return Math.round(value * precision) / precision;
}

function percentile(sorted: readonly number[], quantile: number): number | null {
  if (sorted.length === 0) return null;

  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * quantile) - 1));

  return sorted[index] ?? null;
}

/**
 * Keeps a bounded rolling window of requestAnimationFrame deltas and evaluates missed
 * display opportunities against the measured refresh cadence, not a hard-coded 60Hz clock.
 */
export class FrameBudgetTracker {
  private readonly samples: number[] = [];
  private cursor = 0;
  private filled = false;

  addFrameDuration(durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 1000) return;

    this.samples[this.cursor] = durationMs;
    this.cursor = (this.cursor + 1) % FRAME_BUDGET_SAMPLE_LIMIT;

    if (this.cursor === 0) this.filled = true;
  }

  reset(): void {
    this.samples.length = 0;
    this.cursor = 0;
    this.filled = false;
  }

  getSnapshot(): FrameBudgetSnapshot {
    const chronological = this.filled
      ? [...this.samples.slice(this.cursor), ...this.samples.slice(0, this.cursor)]
      : [...this.samples];

    if (chronological.length === 0) {
      return {
        sampleCount: 0,
        refreshRateHz: null,
        averageFrameMs: null,
        p95FrameMs: null,
        worstFrameMs: null,
        droppedFrameCount: 0,
        droppedFrameRatio: 0,
      };
    }

    const sorted = [...chronological].sort((a, b) => a - b);
    const cadenceWindowSize = Math.min(120, sorted.length);
    const cadenceWindow = sorted.slice(0, cadenceWindowSize);
    const medianCadence = percentile(cadenceWindow, 0.5) ?? 16.6667;
    const nominalFrameMs = Math.max(4, Math.min(34, medianCadence));
    const droppedThreshold = nominalFrameMs * 1.5;
    let sum = 0;
    let droppedFrameCount = 0;

    for (const duration of chronological) {
      sum += duration;

      if (duration > droppedThreshold) {
        droppedFrameCount += Math.max(1, Math.round(duration / nominalFrameMs) - 1);
      }
    }

    const p95 = percentile(sorted, 0.95);
    const worst = sorted[sorted.length - 1] ?? null;

    return {
      sampleCount: chronological.length,
      refreshRateHz:
        chronological.length >= FRAME_BUDGET_MIN_SAMPLE_COUNT
          ? round(1000 / nominalFrameMs)
          : null,
      averageFrameMs: round(sum / chronological.length, 100),
      p95FrameMs: p95 === null ? null : round(p95, 100),
      worstFrameMs: worst === null ? null : round(worst, 100),
      droppedFrameCount,
      droppedFrameRatio: round(droppedFrameCount / chronological.length, 10000),
    };
  }
}
