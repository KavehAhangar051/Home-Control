export const DASHBOARD_TARGET_FPS = 60;

export function createDashboardFrameScheduler(
  requestDisplayFrame = (callback: FrameRequestCallback) =>
    globalThis.requestAnimationFrame(callback),
  cancelDisplayFrame = (id: number) => globalThis.cancelAnimationFrame(id),
) {
  let pending = new Map<number, FrameRequestCallback>();
  let ready = new Map<number, FrameRequestCallback>();
  let displayFrameId: number | null = null;
  let nextId = 0;

  function schedule() {
    if (pending.size > 0 && displayFrameId === null) {
      displayFrameId = requestDisplayFrame(onDisplayFrame);
    }
  }

  function onDisplayFrame(timestamp: number) {
    displayFrameId = null;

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

export const dashboardFrames = createDashboardFrameScheduler();
