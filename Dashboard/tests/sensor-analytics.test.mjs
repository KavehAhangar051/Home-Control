import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  appendSensorHistory,
  getSensorStatistics,
  normalizeSensorHistory,
  SENSOR_HISTORY_MAX_POINTS,
} from "../features/iot/components/analytics/sensorAnalytics.ts";

describe("Sensor analytics history", () => {
  it("drops malformed, expired and future samples while sorting valid history", () => {
    const now = 10_000_000;
    const history = normalizeSensorHistory({
      sensorA: [
        { at: now - 1000, value: 2 },
        { at: now - 2000, value: 1 },
        { at: now - 90_000_000, value: 9 },
        { at: now + 120_000, value: 7 },
        { at: now, value: Number.NaN },
        null,
      ],
      sensorB: "invalid",
    }, now);
    assert.deepEqual(history, {
      sensorA: [{ at: now - 2000, value: 1 }, { at: now - 1000, value: 2 }],
    });
  });

  it("keeps samples ordered, ignores duplicate timestamps and caps retained points", () => {
    const first = appendSensorHistory({}, "sensorA", 10, 1000);
    const duplicate = appendSensorHistory(first, "sensorA", 99, 1000);
    assert.equal(duplicate, first);
    let history = first;
    for (let index = 1; index <= SENSOR_HISTORY_MAX_POINTS + 5; index += 1) {
      history = appendSensorHistory(history, "sensorA", index, 1000 + index);
    }
    assert.equal(history.sensorA.length, SENSOR_HISTORY_MAX_POINTS);
    assert.equal(history.sensorA[0].at, 1006);
    assert.equal(history.sensorA.at(-1).value, SENSOR_HISTORY_MAX_POINTS + 5);
  });

  it("does not append invalid readings or timestamps", () => {
    const history = {};
    assert.equal(appendSensorHistory(history, "sensorA", Number.NaN, 1), history);
    assert.equal(appendSensorHistory(history, " ", 10, 1), history);
    assert.equal(appendSensorHistory(history, "sensorA", 10, Infinity), history);
  });

  it("computes min, max, average and latest from valid readings", () => {
    assert.deepEqual(getSensorStatistics([
      { at: 1, value: 20 },
      { at: 2, value: 10 },
      { at: 3, value: 30 },
    ]), { count: 3, min: 10, max: 30, average: 20, latest: 30 });
    assert.equal(getSensorStatistics([]), null);
  });
});
