import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getDigitalSensorTelemetrySnapshot,
  getSensorTelemetrySnapshot,
  recordAnalogInputTelemetryValue,
  recordDigitalInputTelemetry,
  recordDigitalInputTelemetryValue,
  SENSOR_TELEMETRY_MAX_AGE_MS,
} from "../features/iot/utils/sensorTelemetry.ts";

describe("Sensor telemetry freshness", () => {
  it("keeps recent readings and expires stale readings at the snapshot boundary", () => {
    const now = 1_000_000;
    const segment = (pin) => ({ type: "analog_input", isVirtual: false, pin });

    recordAnalogInputTelemetryValue(segment("telemetry-fresh"), 42, now - 30_000);
    recordAnalogInputTelemetryValue(
      segment("telemetry-stale"),
      100,
      now - SENSOR_TELEMETRY_MAX_AGE_MS - 1,
    );

    const snapshot = getSensorTelemetrySnapshot(now);

    assert.deepEqual(snapshot["telemetry-fresh"], { value: 42, at: now - 30_000 });
    assert.equal(snapshot["telemetry-stale"], undefined);
  });

  it("rejects timestamps far in the future and invalid timestamps", () => {
    const now = 2_000_000;
    const segment = (pin) => ({ type: "analog_input", isVirtual: false, pin });

    recordAnalogInputTelemetryValue(segment("telemetry-future"), 77, now + 120_000);
    recordAnalogInputTelemetryValue(segment("telemetry-invalid"), 88, Number.NaN);

    const snapshot = getSensorTelemetrySnapshot(now);

    assert.equal(snapshot["telemetry-future"], undefined);
    assert.equal(snapshot["telemetry-invalid"], undefined);
  });

  it("records non-virtual digital input states and ignores virtual pins", () => {
    const now = 3_000_000;
    const pir = { type: "input", isVirtual: false, pin: "12" };
    const virtualInput = { type: "input", isVirtual: true, pin: "99" };

    recordDigitalInputTelemetryValue(pir, true, now - 5_000);
    recordDigitalInputTelemetry([pir, virtualInput], { 12: false, 99: true }, now - 1_000);

    const snapshot = getDigitalSensorTelemetrySnapshot(now);

    assert.deepEqual(snapshot["12"], { value: 0, at: now - 1_000 });
    assert.equal(snapshot["99"], undefined);
  });
});
