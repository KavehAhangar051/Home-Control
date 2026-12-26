import {
  executeBatchPinUpdate,
  executeSinglePinUpdate,
} from "../features/iot/hooks/achaemenidState/usePinOperations.ts";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";
import { buildPinsAnalogValue, buildPinsState, buildSegments } from "./fixtures.mjs";

setActiveAuthUserSnapshot({
  id: "pin-interaction-benchmark-owner",
  username: "benchmark-owner",
  displayName: "Benchmark Owner",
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
});

const segments = buildSegments();
const outputSegments = segments.filter(
  (segment) => segment.type !== "input" && segment.type !== "analog_input",
);
const singlePin = outputSegments.find((segment) => segment.type === "relay").pin;
const batchPins = outputSegments.slice(0, 8).map((segment) => segment.pin);
const noOp = () => {};

useIoTStore.setState({
  segments,
  pinsState: buildPinsState(segments),
  pinsAnalogValue: buildPinsAnalogValue(segments),
  pinsLastNonZeroValue: {},
  pinsPwmResolution: Object.fromEntries(
    segments
      .filter((segment) => segment.type === "analog_output")
      .map((segment) => [segment.pin, segment.pwmResolution]),
  ),
  autoOffRemaining: {},
});

const setPinsState = (updater) => useIoTStore.getState().setPinsState(updater);
const syncGateway = {
  syncSinglePin: async () => true,
  syncBatchPins: async () => true,
  syncAnalogPin: async () => true,
};
let nextSingleState = Boolean(useIoTStore.getState().pinsState[singlePin]);
let nextBatchState = false;

export function registerPinInteractionBenchmarks(bench) {
  bench
    .add(
      "pin: optimistic single relay toggle and gateway acknowledgement",
      () => {
        nextSingleState = !nextSingleState;

        return executeSinglePinUpdate(
          singlePin,
          nextSingleState,
          "ui",
          false,
          undefined,
          setPinsState,
          noOp,
          noOp,
          syncGateway,
        );
      },
      { async: true },
    )
    .add(
      "pin: batch sync eight outputs with idempotent state",
      () =>
        executeBatchPinUpdate(
          batchPins.map((targetPin) => ({
            targetPin,
            actionOn: Boolean(useIoTStore.getState().pinsState[targetPin]),
          })),
          "ui",
          noOp,
          noOp,
          syncGateway,
        ),
      { async: true },
    )
    .add("store: merge optimistic state for eight GPIO outputs", () => {
      nextBatchState = !nextBatchState;
      setPinsState((previous) => {
        const next = { ...previous };

        for (let i = 0; i < batchPins.length; i++) {
          next[batchPins[i]] = nextBatchState;
        }

        return next;
      });

      return useIoTStore.getState().pinsState;
    });
}
