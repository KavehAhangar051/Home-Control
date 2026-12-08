import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLatestFrameQueue } from "../features/iot/components/canvas/canvasPointerFrame.ts";
import { FrameBudgetTracker } from "../lib/frameBudget.ts";
import { resolveAdaptivePerformanceTier } from "../lib/performanceTier.ts";

describe("FrameBudgetTracker", () => {
  it("recognizes a stable 60Hz stream without false dropped frames", () => {
    const tracker = new FrameBudgetTracker();

    for (let index = 0; index < 180; index += 1) tracker.addFrameDuration(16.667);

    const snapshot = tracker.getSnapshot();

    assert.equal(snapshot.sampleCount, 180);
    assert.equal(snapshot.refreshRateHz, 60);
    assert.equal(snapshot.droppedFrameCount, 0);
    assert.equal(snapshot.p95FrameMs, 16.67);
  });

  it("uses native high-refresh cadence instead of forcing a 60Hz budget", () => {
    const tracker = new FrameBudgetTracker();

    for (let index = 0; index < 180; index += 1) tracker.addFrameDuration(8.333);

    const snapshot = tracker.getSnapshot();

    assert.equal(snapshot.refreshRateHz, 120);
    assert.equal(snapshot.droppedFrameCount, 0);
  });

  it("counts missed display opportunities from long frame deltas", () => {
    const tracker = new FrameBudgetTracker();

    for (let index = 0; index < 120; index += 1) tracker.addFrameDuration(16.667);
    tracker.addFrameDuration(50);

    const snapshot = tracker.getSnapshot();

    assert.equal(snapshot.droppedFrameCount, 2);
    assert.ok(snapshot.droppedFrameRatio > 0);
    assert.equal(snapshot.worstFrameMs, 50);
  });
});

describe("createLatestFrameQueue", () => {
  it("keeps only the latest scheduled value for each animation frame", () => {
    const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
    const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
    let nextFrameId = 1;
    let pendingFrame = null;
    const applied = [];

    globalThis.requestAnimationFrame = (callback) => {
      const frame = { id: nextFrameId, callback };
      nextFrameId += 1;
      pendingFrame = frame;

      return frame.id;
    };

    globalThis.cancelAnimationFrame = (frameId) => {
      if (pendingFrame?.id === frameId) {
        pendingFrame = null;
      }
    };

    try {
      const queue = createLatestFrameQueue((value) => {
        applied.push(value);
      });

      queue.schedule("first");
      queue.schedule("second");
      queue.schedule("third");

      assert.deepEqual(applied, []);
      assert.ok(pendingFrame);

      const frame = pendingFrame;
      pendingFrame = null;
      frame.callback(16.7);

      assert.deepEqual(applied, ["third"]);

      queue.schedule("fourth");
      queue.cancel();

      assert.equal(pendingFrame, null);
      assert.deepEqual(applied, ["third"]);
    } finally {
      globalThis.requestAnimationFrame = originalRequestAnimationFrame;
      globalThis.cancelAnimationFrame = originalCancelAnimationFrame;
    }
  });

  it("flushes the latest pending value synchronously before a final commit", () => {
    const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
    const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
    let pendingFrame = null;
    const applied = [];

    globalThis.requestAnimationFrame = (callback) => {
      pendingFrame = { id: 1, callback };

      return 1;
    };

    globalThis.cancelAnimationFrame = (frameId) => {
      if (pendingFrame?.id === frameId) {
        pendingFrame = null;
      }
    };

    try {
      const queue = createLatestFrameQueue((value) => {
        applied.push(value);
      });

      queue.schedule({ x: 1, y: 1 });
      queue.schedule({ x: 8, y: 13 });
      queue.flush();

      assert.equal(pendingFrame, null);
      assert.deepEqual(applied, [{ x: 8, y: 13 }]);
    } finally {
      globalThis.requestAnimationFrame = originalRequestAnimationFrame;
      globalThis.cancelAnimationFrame = originalCancelAnimationFrame;
    }
  });
});

describe("resolveAdaptivePerformanceTier", () => {
  it("keeps the user-requested lite tier when animations are disabled", () => {
    assert.equal(
      resolveAdaptivePerformanceTier({
        animationsEnabled: false,
        droppedFrameRatio: 0,
        sampleCount: 180,
        previousTier: "full",
      }),
      "lite",
    );
  });

  it("ignores cadence samples until the warm-up window is populated", () => {
    assert.equal(
      resolveAdaptivePerformanceTier({
        animationsEnabled: true,
        droppedFrameRatio: 0.5,
        sampleCount: 12,
        previousTier: "full",
      }),
      "full",
    );
  });

  it("demotes quickly on sustained dropped frames and promotes only after a clean window", () => {
    assert.equal(
      resolveAdaptivePerformanceTier({
        animationsEnabled: true,
        droppedFrameRatio: 0.09,
        sampleCount: 180,
        previousTier: "full",
      }),
      "lite",
    );

    assert.equal(
      resolveAdaptivePerformanceTier({
        animationsEnabled: true,
        droppedFrameRatio: 0.05,
        sampleCount: 180,
        previousTier: "lite",
      }),
      "lite",
    );

    assert.equal(
      resolveAdaptivePerformanceTier({
        animationsEnabled: true,
        droppedFrameRatio: 0.01,
        sampleCount: 180,
        previousTier: "lite",
      }),
      "full",
    );
  });
});
