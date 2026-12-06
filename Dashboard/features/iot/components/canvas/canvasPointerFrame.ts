export interface LatestFrameQueue<T> {
  schedule: (value: T) => void;
  flush: () => void;
  cancel: () => void;
}

/**
 * Keep only the latest pointer event and process it at most once per display
 * frame. Pointer-up can flush the final coordinates synchronously before commit.
 */
export function createLatestFrameQueue<T>(
  onFrame: (value: T) => void,
): LatestFrameQueue<T> {
  let frameId: number | null = null;
  let pendingValue: T | null = null;

  const cancel = () => {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }

    pendingValue = null;
  };

  const flush = () => {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }

    const latest = pendingValue;
    pendingValue = null;

    if (latest !== null) onFrame(latest);
  };

  const schedule = (value: T) => {
    pendingValue = value;

    if (frameId !== null) return;

    frameId = requestAnimationFrame(() => {
      frameId = null;
      const latest = pendingValue;
      pendingValue = null;

      if (latest !== null) onFrame(latest);
    });
  };

  return { schedule, flush, cancel };
}
