// Partial production-adapter tests. These do not claim actuator authorization or origin coverage.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { LiveDeviceSyncAdapter } from "../features/iot/services/deviceGatewayAdapter.ts";
import { setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";

const success = { success: true, message: "ok" };
const testOwner = {
  id: "transport-wiring-owner",
  username: "test-owner",
  displayName: "Transport Wiring Owner",
  role: "owner",
  status: "active",
  permissions: {
    allowedViews: [],
    deviceAccess: { mode: "all", groups: [], segmentIds: [], compositeDeviceIds: [] },
    canControlOutputs: true,
    canExecuteMacros: true,
    canUseVoiceCommands: true,
    canEditHardwareConfig: true,
  },
};

afterEach(() => setActiveAuthUserSnapshot(null));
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
  const pending = adapter.syncSinglePin("2", true, "ui");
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
  assert.equal(await ble.syncSinglePin("2", true, "ui"), false);
  assert.equal(await ble.syncAnalogPin("2", 2049, "ui"), false);
  assert.equal(await ble.syncBatchPins([{ targetPin: "2", actionOn: true }], "ui"), false);
  assert.deepEqual(events, ["ble", "ble", "ble"]);
  const ws = new LiveDeviceSyncAdapter({ ...common, isBleConnected: () => false });
  assert.equal(await ws.syncSinglePin("2", true, "ui"), false);
  assert.deepEqual(events, ["ble", "ble", "ble", "ws"]);
});

test("accepted WS batch persists afterward; control read still dispatches", async () => {
  const events = [];
  const frames = [];
  const adapter = new LiveDeviceSyncAdapter({
    isBleConnected: () => false,
    getSegments: () => [],
    isCloudflareEnabled: () => true,
    getIsLocalWebSocketConnected: () => true,
    getLocalWs: () => ({ readyState: 1, send: (raw) => frames.push(raw) }),
    updateBatchPinsOnCloudflare: async () => {
      events.push("persist");
      return success;
    },
  });
  assert.equal(await adapter.syncBatchPins([{ targetPin: "2", actionOn: true }], "ui"), true);
  // The socket carries wire v2 frames, so the assertions read opcodes rather than JSON command names.
  assert.deepEqual(Array.from(frames[0]), [0x83, 0x01, 2 | 0x80]);
  assert.deepEqual(events, ["persist"]);
  assert.equal(adapter.readAnalogInput("2"), true);
  assert.deepEqual(Array.from(frames[1]), [0x87, 2]);
});

test("actual gateway rejects invalid pin, duty, timer and groups without any wire or persistence", async () => {
  const events = [];
  const adapter = new LiveDeviceSyncAdapter({
    isBleConnected: () => false,
    getSegments: () => [],
    isCloudflareEnabled: () => true,
    getIsLocalWebSocketConnected: () => false,
    getLocalWs: () => null,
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
    updatePinOnCloudflare: async () => {
      events.push("persist");
      return success;
    },
    updateAnalogPinOnCloudflare: async () => {
      events.push("persist");
      return success;
    },
    updateBatchPinsOnCloudflare: async () => {
      events.push("persist");
      return success;
    },
  });
  for (const value of [-1, 4096, Infinity, NaN])
    assert.equal(await adapter.syncAnalogPin("2", value, "ui"), false);
  for (const pin of ["-1", "256", "not-a-pin", "1.5"])
    assert.equal(await adapter.syncSinglePin(pin, true, "ui"), false);
  assert.equal(await adapter.syncSinglePin("2", true, "ui", { autoOff: Infinity }), false);
  assert.equal(
    await adapter.syncBatchPins(
      [
        { targetPin: "2", actionOn: true },
        { targetPin: "2", actionOn: false },
      ],
      "ui",
    ),
    false,
  );
  assert.equal(
    await adapter.syncBatchPins(
      Array.from({ length: 256 }, (_, i) => ({ targetPin: String(i), actionOn: true })),
      "ui",
    ),
    false,
  );
  assert.deepEqual(events, []);
});

test("shared single-pin operation flips optimistically and ignores pending or older completions", async () => {
  setActiveAuthUserSnapshot(testOwner);
  const { useIoTStore } = await import("../features/iot/hooks/useIoTStore.ts");
  const { executeSinglePinUpdate } = await import(
    "../features/iot/hooks/achaemenidState/usePinOperations.ts"
  );
  useIoTStore.getState().setPinsState({ 21: false });
  const pending = [];
  const gateway = { syncSinglePin: () => new Promise((resolve) => pending.push(resolve)) };
  const setState = useIoTStore.getState().setPinsState;
  const first = executeSinglePinUpdate(
    "21",
    true,
    "ui",
    false,
    undefined,
    setState,
    () => {},
    () => {},
    gateway,
  );
  // The requested state lands on the press itself, before the transport answers.
  assert.equal(useIoTStore.getState().pinsState["21"], true);
  const second = executeSinglePinUpdate(
    "21",
    false,
    "ui",
    false,
    undefined,
    setState,
    () => {},
    () => {},
    gateway,
  );
  pending[1](true);
  assert.equal(await second, true);
  pending[0](true);
  assert.equal(await first, true);
  assert.equal(useIoTStore.getState().pinsState["21"], false);

  const third = executeSinglePinUpdate(
    "21",
    true,
    "ui",
    false,
    undefined,
    setState,
    () => {},
    () => {},
    gateway,
  );
  pending[2](false);
  assert.equal(await third, false);
  assert.equal(useIoTStore.getState().pinsState["21"], false);
});
