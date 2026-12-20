import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  clearDashboardInputEvents,
  getDashboardInputEvents,
  recordDashboardInputTransition,
} from "../features/iot/utils/dashboardInputEvents.ts";

afterEach(() => clearDashboardInputEvents());

describe("Dashboard macro input-event journal", () => {
  it("records ordinary switch edges without inventing hold or double-click gestures", () => {
    recordDashboardInputTransition("14", true, 1000, false, false);
    recordDashboardInputTransition("14", false, 1100, false, false);
    recordDashboardInputTransition("14", true, 1200, false, false);

    const events = getDashboardInputEvents(1300);

    assert.deepEqual(events.map((event) => event.eventHoldTime), [0, 0, 0]);
  });

  it("records a double-click for push buttons in either electrical polarity", () => {
    recordDashboardInputTransition("12", true, 1000, false, true);
    recordDashboardInputTransition("12", false, 1100, false, true);
    recordDashboardInputTransition("12", true, 1250, false, true);

    const events = getDashboardInputEvents(1300);

    assert.equal(events.at(-1)?.eventHoldTime, -1);

    clearDashboardInputEvents();
    recordDashboardInputTransition("13", false, 2000, false, true);
    recordDashboardInputTransition("13", true, 2100, false, true);
    recordDashboardInputTransition("13", false, 2250, false, true);

    assert.equal(getDashboardInputEvents(2300).at(-1)?.eventHoldTime, -1);
  });

  it("materializes 3, 5, and 10-second holds only for push buttons", () => {
    recordDashboardInputTransition("12", true, 1000, false, true);

    const events = getDashboardInputEvents(11000);
    assert.deepEqual(
      events.filter((event) => event.eventHoldTime > 0).map((event) => event.eventHoldTime),
      [3, 5, 10],
    );
  });

  it("records sensor edges as instantaneous events and never as button gestures", () => {
    recordDashboardInputTransition("27", true, 1000, true, false);
    recordDashboardInputTransition("27", false, 1050, true, false);

    const events = getDashboardInputEvents(11000);
    assert.deepEqual(events.map((event) => event.eventHoldTime), [0, 0]);
  });

  it("expires old events and bounds the journal to 512 entries", () => {
    for (let i = 0; i < 520; i += 1) {
      recordDashboardInputTransition("14", i % 2 === 0, 1000 + i, true, false);
    }

    const events = getDashboardInputEvents(5000);
    assert.equal(events.length, 512);

    const expired = getDashboardInputEvents(3_700_000);
    assert.equal(expired.length, 0);
  });
});
