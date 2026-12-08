import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planAddSegment } from "../features/iot/hooks/achaemenidState/core/segmentOperations.ts";
import {
  isDigitalSensorInput,
  normalizeDigitalInputConfig,
} from "../features/iot/utils/digitalInput.ts";

describe("Digital input component metadata", () => {
  it("keeps legacy digital inputs classified as keys", () => {
    assert.deepEqual(normalizeDigitalInputConfig(), {
      source: "switch",
      sensorModel: undefined,
    });

    const created = planAddSegment({
      input: { type: "input", pin: "25" },
      segments: [],
      targetPlaceholderId: null,
    });

    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.newSegment.digitalInputSource, "switch");
    assert.equal(created.newSegment.digitalSensorModel, undefined);
  });

  it("persists the selected PIR model when creating a digital sensor segment", () => {
    const created = planAddSegment({
      input: {
        type: "input",
        pin: "26",
        digitalInputConfig: { source: "sensor", sensorModel: "pir" },
      },
      segments: [],
      targetPlaceholderId: null,
    });

    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.newSegment.digitalInputSource, "sensor");
    assert.equal(created.newSegment.digitalSensorModel, "pir");
  });

  it("defaults incomplete sensor metadata to a generic digital sensor", () => {
    assert.deepEqual(normalizeDigitalInputConfig("sensor"), {
      source: "sensor",
      sensorModel: "generic",
    });
  });

  it("does not retain sensor models for key inputs", () => {
    assert.deepEqual(normalizeDigitalInputConfig("switch", "pir"), {
      source: "switch",
      sensorModel: undefined,
    });
  });

  it("identifies only digital sensor input segments as sensor-driven", () => {
    assert.equal(isDigitalSensorInput("input", "sensor"), true);
    assert.equal(isDigitalSensorInput("input", "switch"), false);
    assert.equal(isDigitalSensorInput("analog_input", "sensor"), false);
  });
});
