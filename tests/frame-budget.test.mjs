import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FrameBudgetTracker } from "../lib/frameBudget.ts";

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
