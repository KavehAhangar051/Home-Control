export const DASHBOARD_FRAME_RATE = 60;
export const DASHBOARD_FRAME_INTERVAL_MS = 1000 / DASHBOARD_FRAME_RATE;

const FRAME_TIMESTAMP_TOLERANCE_MS = 0.5;

export function createDashboardFramePacer(
  requestDisplayFrame = (callback: FrameRequestCallback) =>
    globalThis.requestAnimationFrame(callback),
  cancelDisplayFrame = (id: number) => globalThis.cancelAnimationFrame(id),
) {
  let pending = new Map<number, FrameRequestCallback>();
  let ready = new Map<number, FrameRequestCallback>();
  let displayFrameId: number | null = null;
  let nextId = 0;
  let lastFrameTime = Number.NEGATIVE_INFINITY;
  let deadline = Number.NEGATIVE_INFINITY;

  function schedule() {
    if (pending.size > 0 && displayFrameId === null) {
      displayFrameId = requestDisplayFrame(onDisplayFrame);
    }
  }

  function onDisplayFrame(timestamp: number) {
    displayFrameId = null;

    if (timestamp <= lastFrameTime || timestamp >= deadline + DASHBOARD_FRAME_INTERVAL_MS) {
      deadline = timestamp;
    }

    if (timestamp + FRAME_TIMESTAMP_TOLERANCE_MS < deadline) {
      schedule();

      return;
    }

    lastFrameTime = timestamp;
    deadline += DASHBOARD_FRAME_INTERVAL_MS;

    const batch = pending;
    pending = ready;
    ready = batch;

    for (const callback of ready.values()) {
      try {
        callback(timestamp);
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }

    ready.clear();
  }

  return {
    request(callback: FrameRequestCallback): number {
      const id = ++nextId;
      pending.set(id, callback);
      schedule();

      return id;
    },
    cancel(id: number): void {
      pending.delete(id);
      ready.delete(id);

      if (pending.size === 0 && displayFrameId !== null) {
        cancelDisplayFrame(displayFrameId);
        displayFrameId = null;
      }
    },
  };
}

export const dashboardFrames = createDashboardFramePacer();
