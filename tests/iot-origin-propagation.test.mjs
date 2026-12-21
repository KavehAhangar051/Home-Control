import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { LiveDeviceSyncAdapter } from "../features/iot/services/deviceGatewayAdapter.ts";
import {
  executeSinglePinUpdate,
  resolveEffectiveToggleBase,
} from "../features/iot/hooks/achaemenidState/usePinOperations.ts";
import {
  logicalOutput,
  logicalOutputSnapshot,
} from "../features/iot/utils/outputPolarity.ts";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";
import { executeVoiceCommand } from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { dispatchPendingWorkflowActions } from "../features/iot/components/workflows/workflowRuntimeHelpers.ts";
import {
  dispatchLightingBrightness,
  dispatchMoodScene,
} from "../features/lighting/lightingOriginDispatch.ts";

const testOwner = {
  id: "test-owner",
  username: "owner",
  displayName: "Test Owner",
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

beforeEach(() => setActiveAuthUserSnapshot(testOwner));
afterEach(() => setActiveAuthUserSnapshot(null));

test("refuses hardware dispatch when no authenticated principal is active", async () => {
  setActiveAuthUserSnapshot(null);
  let dispatches = 0;

  const allowed = await executeSinglePinUpdate(
    "21",
    true,
    "ui",
    false,
    undefined,
    useIoTStore.getState().setPinsState,
    () => {},
    () => {},
    {
      syncSinglePin: async () => {
        dispatches += 1;
        return true;
      },
    },
  );

  assert.equal(allowed, false);
  assert.equal(dispatches, 0);
});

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

test("analog_output toggle and telemetry normalization derive on/off state from PWM duty", () => {
  const pwmSegment = { pin: "21", type: "analog_output", pwmResolution: 12 };

  // Desynced analog state: pinsState is false/undefined while duty > 0 -> toggle must treat as ON so next click turns OFF
  assert.equal(resolveEffectiveToggleBase(pwmSegment, false, 1024), true);
  assert.equal(resolveEffectiveToggleBase(pwmSegment, undefined, 255), true);
  assert.equal(resolveEffectiveToggleBase(pwmSegment, false, 0), false);
  assert.equal(resolveEffectiveToggleBase(pwmSegment, true, 0), true);
  assert.equal(resolveEffectiveToggleBase({ type: "gpio_toggle" }, false, 1024), false);

  // Non-inverted analog telemetry with stale state flag stays synchronized with duty
  assert.deepEqual(logicalOutput(pwmSegment, false, 1024, 12), { state: true, value: 1024 });
  assert.deepEqual(logicalOutput(pwmSegment, true, 0, 12), { state: false, value: 0 });
  assert.deepEqual(
    logicalOutputSnapshot(
      { segments: [pwmSegment], pinsPwmResolution: { 21: 12 } },
      { 21: false },
      { 21: 512 },
    ),
    { states: { 21: true }, values: { 21: 512 } },
  );
  assert.deepEqual(
    logicalOutputSnapshot(
      { segments: [pwmSegment], pinsPwmResolution: { 21: 12 } },
      { 21: true },
      { 21: 0 },
    ),
    { states: { 21: false }, values: { 21: 0 } },
  );
});
