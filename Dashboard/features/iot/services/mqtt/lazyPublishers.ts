/**
 * Lazy access to the MQTT/WebSocket segment & rule encoders.
 *
 * Hardware commands are fired after local state has already been updated, so callers
 * never await the wire encoder and must never let a failed chunk load break an
 * optimistic UI update. Before this module existed, every mutation site repeated the
 * same `void import(...).then(({ publishX }) => publishX(...))` block; that duplication
 * is what this small facade removes.
 *
 * Contract:
 * - `withSegmentPublishers` is fire-and-forget: it returns nothing and swallows a
 *   rejected chunk load after reporting it to the console.
 * - The dynamic `import()` is shared, so a failed load is retried on the next call
 *   instead of being cached as a permanent failure.
 */
export type SegmentPublishers = typeof import("./segmentPublishers");

let publishersPromise: Promise<SegmentPublishers> | null = null;

function loadSegmentPublishers(): Promise<SegmentPublishers> {
  if (!publishersPromise) {
    publishersPromise = import("./segmentPublishers").catch((cause: unknown) => {
      publishersPromise = null;
      console.warn("[MQTT] Segment publisher chunk failed to load.", cause);

      throw cause;
    });
  }

  return publishersPromise;
}

/** Runs `emit` with the lazy publisher module; a rejected load is logged, never thrown. */
export function withSegmentPublishers(emit: (publishers: SegmentPublishers) => void): void {
  void loadSegmentPublishers()
    .then(emit)
    .catch(() => {
      // Already reported by loadSegmentPublishers; the optimistic state stays authoritative.
    });
}
