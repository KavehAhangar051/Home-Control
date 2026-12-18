// Partial production-adapter tests. These do not claim actuator authorization or origin coverage.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LiveDeviceSyncAdapter } from "../features/iot/services/deviceGatewayAdapter.ts";

const success = { success: true, message: "ok" };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("actual adapter persists only after accepted async BLE send", async () => {
  let finish;
  const events = [];
  const adapter = new LiveDeviceSyncAdapter({
    isBleConnected: () => true,
    sendBleCommand: () => {
      events.push("ble-start");
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    getSegments: () => [],
    isCloudflareEnabled: () => true,
    updatePinOnCloudflare: async () => {
      events.push("persist");
      return success;
    },
  });
  const pending = adapter.syncSinglePin("2", true);
  await tick();
  assert.deepEqual(events, ["ble-start"]);
  finish(true);
  assert.equal(await pending, true);
  assert.deepEqual(events, ["ble-start", "persist"]);
});

test("failed or ambiguous BLE/WS writes cause no fallback and no cloud write", async () => {
  const events = [];
  const common = {
    getSegments: () => [],
    isCloudflareEnabled: () => true,
    updatePinOnCloudflare: async () => {
      events.push("persist-single");
      return success;
    },
    updateAnalogPinOnCloudflare: async () => {
      events.push("persist-analog");
      return success;
    },
    updateBatchPinsOnCloudflare: async () => {
      events.push("persist-batch");
      return success;
    },
    publishPinCommand: () => {
      events.push("mqtt");
      return true;
    },
    publishAnalogOutputCommand: () => {
      events.push("mqtt");
      return true;
    },
    publishBatchPinCommand: () => {
      events.push("mqtt");
      return true;
    },
    getIsLocalWebSocketConnected: () => true,
    getLocalWs: () => ({
      readyState: 1,
      send: () => {
        events.push("ws");
        throw new Error("uncertain write");
      },
    }),
  };
  const ble = new LiveDeviceSyncAdapter({
    ...common,
    isBleConnected: () => true,
    sendBleCommand: async () => {
      events.push("ble");
      return false;
    },
  });
  assert.equal(await ble.syncSinglePin("2", true), false);
  assert.equal(await ble.syncAnalogPin("2", 2049), false);
  assert.equal(await ble.syncBatchPins([{ targetPin: "2", actionOn: true }]), false);
  assert.deepEqual(events, ["ble", "ble", "ble"]);
  const ws = new LiveDeviceSyncAdapter({ ...common, isBleConnected: () => false });
  assert.equal(await ws.syncSinglePin("2", true), false);
  assert.deepEqual(events, ["ble", "ble", "ble", "ws"]);
});

test("accepted WS batch persists afterward; control read still dispatches", async () => {
  const events = [];
  const adapter = new LiveDeviceSyncAdapter({
    isBleConnected: () => false,
    getSegments: () => [],
    isCloudflareEnabled: () => true,
    getIsLocalWebSocketConnected: () => true,
    getLocalWs: () => ({ readyState: 1, send: (raw) => events.push(JSON.parse(raw).command) }),
    updateBatchPinsOnCloudflare: async () => {
      events.push("persist");
      return success;
    },
  });
  assert.equal(await adapter.syncBatchPins([{ targetPin: "2", actionOn: true }]), true);
  assert.deepEqual(events, ["batch_state", "persist"]);
  assert.equal(adapter.readAnalogInput("2"), true);
  assert.equal(events[2], "read_analog");
});
