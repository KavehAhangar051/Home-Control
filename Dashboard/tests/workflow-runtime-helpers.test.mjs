import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scheduleUnlatchedTimers } from "../features/iot/components/workflows/workflowRuntimeHelpers.ts";

describe("Workflow runtime timer scheduling", () => {
  it("does not reschedule timers that are already latched", () => {
    const timerIds = ["timer-a", "timer-b"];
    const latchedTimers = new Set(timerIds);
    let scheduledCount = 0;

    scheduleUnlatchedTimers(
      timerIds,
      [
        { id: "timer-a", kind: "timer" },
        { id: "timer-b", kind: "timer" },
      ],
      latchedTimers,
      () => {
        scheduledCount += 1;
      },
      () => {
        scheduledCount += 1;
      },
    );

    assert.equal(scheduledCount, 0);
    assert.deepEqual([...latchedTimers], timerIds);
  });
});
