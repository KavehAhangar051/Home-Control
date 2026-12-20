import assert from "node:assert/strict";
import { test } from "node:test";
import { LiveDeviceSyncAdapter } from "../features/iot/services/deviceGatewayAdapter.ts";
import { executeSinglePinUpdate } from "../features/iot/hooks/achaemenidState/usePinOperations.ts";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { executeVoiceCommand } from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { dispatchPendingWorkflowActions } from "../features/iot/components/workflows/workflowRuntimeHelpers.ts";
import {
  dispatchLightingBrightness,
  dispatchMoodScene,
} from "../features/lighting/lightingOriginDispatch.ts";

test("shared pin operation preserves explicit UI and AI origins to gateway", async () => {
  const received = [];
  const gateway = {
    syncSinglePin: async (pin, state, origin) => {
      received.push([pin, state, origin]);
      return true;
    },
  };
  for (const origin of ["ui", "ai_agent"]) {
    assert.equal(
      await executeSinglePinUpdate(
        "21",
        true,
        origin,
        false,
        undefined,
        useIoTStore.getState().setPinsState,
        () => {},
        () => {},
        gateway,
      ),
      true,
    );
  }
  assert.deepEqual(
    received.map((v) => v[2]),
    ["ui", "ai_agent"],
  );
});

test("analog power toggles keep the live PWM duty in sync and restore last brightness", async () => {
  const initialState = useIoTStore.getState();
  initialState.setSegments([
    { id: "pwm-test", title: "چراغ PWM", pin: "21", type: "analog_output", group: "Test", pwmResolution: 12 },
  ]);
  initialState.setPinsState({ 21: true });
  initialState.setPinsAnalogValue({ 21: 1024 });
  initialState.setPinsLastNonZeroValue({ 21: 1024 });
  initialState.setPinsPwmResolution({ 21: 12 });
  const sent = [];
  const gateway = {
    syncAnalogPin: async (pin, duty) => {
      sent.push([pin, duty]);
      return true;
    },
  };

  assert.equal(
    await executeSinglePinUpdate(
      "21",
      false,
      "ui",
      false,
      undefined,
      useIoTStore.getState().setPinsState,
      () => {},
      () => {},
      gateway,
    ),
    true,
  );
  assert.equal(useIoTStore.getState().pinsState["21"], false);
  assert.equal(useIoTStore.getState().pinsAnalogValue["21"], 0);

  assert.equal(
    await executeSinglePinUpdate(
      "21",
      true,
      "ui",
      false,
      undefined,
      useIoTStore.getState().setPinsState,
      () => {},
      () => {},
      gateway,
    ),
    true,
  );
  assert.deepEqual(sent, [["21", 0], ["21", 1024]]);
  assert.equal(useIoTStore.getState().pinsAnalogValue["21"], 1024);
  const currentState = useIoTStore.getState();
  currentState.setSegments(initialState.segments);
  currentState.setPinsState(initialState.pinsState);
  currentState.setPinsAnalogValue(initialState.pinsAnalogValue);
  currentState.setPinsLastNonZeroValue(initialState.pinsLastNonZeroValue);
  currentState.setPinsPwmResolution(initialState.pinsPwmResolution);
});

test("voice parser and workflow runtime tag their own sends", () => {
  const voice = [];
  const result = executeVoiceCommand("چراغ مطالعه را روشن کن", {
    segments: [{ pin: "18", title: "چراغ مطالعه" }],
    handleSetPinState: (pin, state, origin) => {
      voice.push([pin, state, origin]);
      return true;
    },
    handleBatchPinState: (actions, origin) => {
      voice.push([actions, origin]);
      return true;
    },
    showToast: () => {},
  });
  assert.equal(result.matched, true);
  assert.equal(voice[0][2], "voice");
  const workflow = [];
  dispatchPendingWorkflowActions(
    [{ nodeId: "a", targetPin: "18", actionOn: true, actionMode: "level" }],
    { current: new Set() },
    { current: "" },
    { 18: false },
    (...args) => workflow.push(args),
  );
  assert.deepEqual(workflow, [["18", true, "workflow"]]);
});

test("lighting scenes tag digital and analog actions instead of impersonating UI", () => {
  const calls = [];
  dispatchMoodScene(
    [
      { pin: "2", type: "gpio_toggle" },
      { pin: "3", type: "analog_output", pwmResolution: 8 },
    ],
    {},
    { digitalOn: true, analogPercent: 50 },
    {
      batch: (...args) => calls.push(["batch", ...args]),
      analog: (...args) => calls.push(["analog", ...args]),
    },
  );
  assert.equal(calls[0][2], "scene");
  assert.equal(calls[1][3], "scene");
});

test("gateway passes metadata to mocked MQTT and BLE without changing payloads", async () => {
  const calls = [];
  const common = {
    getSegments: () => [],
    isCloudflareEnabled: () => false,
    getIsLocalWebSocketConnected: () => false,
    getLocalWs: () => null,
  };
  const mqtt = new LiveDeviceSyncAdapter({
    ...common,
    isBleConnected: () => false,
    publishPinCommand: (pin, state, origin, timer) => {
      calls.push([pin, state, origin, timer]);
      return true;
    },
  });
  assert.equal(await mqtt.syncSinglePin("2", true, "voice", { autoOff: 5 }), true);
  const ble = new LiveDeviceSyncAdapter({
    ...common,
    isBleConnected: () => true,
    sendBleCommand: async (payload, origin) => {
      calls.push([payload, origin]);
      return true;
    },
  });
  assert.equal(await ble.syncSinglePin("3", false, "workflow"), true);
  assert.deepEqual(calls, [
    ["2", true, "voice", 5],
    [{ command: "set_state", pin: 3, state: 0, timer: undefined }, "workflow"],
  ]);
});

test("lighting slider dispatch is tagged as an interactive UI action", () => {
  const calls = [];
  dispatchLightingBrightness("3", 128, false, (...args) => calls.push(args));
  assert.deepEqual(calls, [["3", 128, "ui", { persistToCloud: false }]]);
});
