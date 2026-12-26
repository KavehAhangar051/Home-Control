import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createWorkflowPinsStateSelector } from "../features/iot/components/workflows/workflowRuntimeHelpers.ts";

describe("Workflow runtime pin selector", () => {
  it("reuses its snapshot when only unrelated pins change", () => {
    const selectPins = createWorkflowPinsStateSelector(["18", "34"]);
    const first = selectPins({ pinsState: { "18": true, "34": false, "4": false } });
    const unrelatedUpdate = selectPins({
      pinsState: { "18": true, "34": false, "4": true, "5": true },
    });

    assert.deepEqual(first, { "18": true, "34": false });
    assert.strictEqual(unrelatedUpdate, first);
  });

  it("returns a new snapshot when a referenced pin changes", () => {
    const selectPins = createWorkflowPinsStateSelector(["18", "34"]);
    const first = selectPins({ pinsState: { "18": true, "34": false } });
    const next = selectPins({ pinsState: { "18": false, "34": false } });

    assert.deepEqual(next, { "18": false, "34": false });
    assert.notStrictEqual(next, first);
  });

  it("keeps an empty selector stable across all pin updates", () => {
    const selectPins = createWorkflowPinsStateSelector([]);
    const first = selectPins({ pinsState: { "18": true } });
    const next = selectPins({ pinsState: { "18": false, "34": true } });

    assert.deepEqual(first, {});
    assert.strictEqual(next, first);
  });
});
