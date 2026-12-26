import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseMqttStateMessage } from "../features/iot/services/mqtt/messageParser.ts";

const encode = (value) => new TextEncoder().encode(JSON.stringify(value));

describe("MQTT state snapshot parsing", () => {
  it("normalizes output timer remaining seconds with pin states", () => {
    const parsed = parseMqttStateMessage(
      encode({
        type: "state_sync",
        states: { 5: true, 18: false },
        timers: { 5: 297.2, 18: 45 },
      }),
    );

    assert.deepEqual(parsed, {
      kind: "state_sync",
      states: { 5: true, 18: false },
      timers: { 5: 298, 18: 0 },
    });
  });

  it("treats missing timer metadata as inactive for every synchronized pin", () => {
    const parsed = parseMqttStateMessage(encode({ type: "state_sync", states: { 5: true } }));

    assert.deepEqual(parsed, {
      kind: "state_sync",
      states: { 5: true },
      timers: { 5: 0 },
    });
  });

  it("parses optional ids map in state_sync while preserving legacy payloads without ids", () => {
    const parsed = parseMqttStateMessage(
      encode({
        type: "state_sync",
        states: { 5: true },
        ids: { 5: "gpio_5", 9: "  ", 10: 123, 11: "x".repeat(32) },
        timers: { 5: 0 },
      }),
    );

    assert.deepEqual(parsed, {
      kind: "state_sync",
      states: { 5: true },
      timers: { 5: 0 },
      ids: { 5: "gpio_5" },
    });
  });
});


  it("parses bus_sync snapshots with buses, codes, and rules", () => {
    const parsed = parseMqttStateMessage(
      encode({
        type: "bus_sync",
        buses: [{ id: 1, k: 2, f: 1, p: [4, 5], v: 9600 }],
        codes: [{ id: 2, b: 1, d: 1, e: 1, h: "READ" }],
        rules: [{ id: 3, b: 1, c: 2, cd: [[1, 5, 2, 10]] }],
      }),
    );

    assert.deepEqual(parsed, {
      kind: "bus_sync",
      snapshot: {
        buses: [{ id: 1, k: 2, f: 1, p: [4, 5], v: 9600 }],
        codes: [{ id: 2, b: 1, d: 1, e: 1, f: 1, a: 0, r: 0, l: 0, m: 0, h: "READ" }],
        rules: [{
          id: 3, b: 1, c: 2, f: 1, k: 0, t: 0, v: 0, d: 0,
          cl: 0, cc: 1, cd: [[1, 5, 2, 10]],
        }],
      },
    });
  });

describe("malformed MQTT boundary payloads", () => {
  it("ignores valid JSON values that are not message objects", () => {
    for (const value of [null, [], "online", 42]) {
      assert.deepEqual(parseMqttStateMessage(encode(value)), { kind: "ignored" });
    }
  });

  it("rejects non-finite and out-of-range telemetry without propagating it", () => {
    const parsed = parseMqttStateMessage(
      encode({
        type: "state_sync",
        states: { 1: true, 2: true },
        values: { 1: "NaN", 2: 99999 },
        resolutions: { 1: 12, 2: 13 },
        timers: { 1: "Infinity", 2: -1 },
      }),
    );

    assert.deepEqual(parsed, {
      kind: "state_sync",
      states: { 1: true, 2: true },
      timers: { 1: 0, 2: 0 },
      values: { 2: 4095 },
      resolutions: { 1: 12 },
    });
  });
});

describe("pin_update telemetry parser", () => {
  it("parses physical pin_update payloads as kind pin_update", () => {
    const parsed = parseMqttStateMessage(
      encode({ type: "pin_update", pin: 5, state: true, source: "physical_input" }),
    );

    assert.deepEqual(parsed, {
      kind: "pin_update",
      pinId: "5",
      state: true,
      source: "json",
      value: undefined,
      resolution: undefined,
    });
  });
});
