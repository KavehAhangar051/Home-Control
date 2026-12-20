import assert from "node:assert/strict";
import { test } from "node:test";
import { executeSinglePinUpdate } from "../features/iot/hooks/achaemenidState/usePinOperations.ts";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";
import { finishPinFeedback, isPinPending, setPinFeedback, subscribePinFeedback } from "../features/iot/hooks/achaemenidState/pinFeedback.ts";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function execute(pin, state, gateway) {
  return executeSinglePinUpdate(pin, state, "ui", false, undefined,
    useIoTStore.getState().setPinsState, () => {}, () => {}, gateway);
}

test("newer command keeps feedback when an older request finishes", () => {
  const a = Symbol();
  const b = Symbol();
  const changes = [];
  const stop = subscribePinFeedback("4", () => changes.push(isPinPending("4")));
  setPinFeedback("4", a);
  setPinFeedback("4", b);
  finishPinFeedback("4", a);
  assert.equal(isPinPending("4"), true);
  finishPinFeedback("4", b);
  stop();
  assert.deepEqual(changes, [true, false]);
});

test("other pins, eviction and unsubscribe are isolated", () => {
  let calls = 0;
  const stop = subscribePinFeedback("5", () => { calls += 1; });
  setPinFeedback("6", Symbol());
  setPinFeedback("6", null);
  assert.equal(calls, 0);
  setPinFeedback("5", Symbol());
  stop();
  setPinFeedback("5", null);
  assert.equal(isPinPending("5"), false);
  assert.equal(calls, 1);
});

test("mock gateway: slow independent pins, out-of-order and failed dispatch", async () => {
  const requests = [];
  const gateway = { syncSinglePin: (pin, state) => { const request = deferred(); requests.push({ pin, state, ...request }); return request.promise; } };
  const a = execute("221", true, gateway);
  const b = execute("221", false, gateway);
  const c = execute("222", true, gateway);
  assert.equal(isPinPending("221"), true);
  assert.equal(isPinPending("222"), true);
  await new Promise((resolve) => setTimeout(resolve, 800));
  requests[0].resolve(true);
  assert.equal(await a, true);
  assert.equal(isPinPending("221"), true);
  requests[2].resolve(false);
  assert.equal(await c, false);
  assert.equal(isPinPending("222"), false);
  assert.equal(isPinPending("221"), true);
  requests[1].resolve(true);
  assert.equal(await b, true);
  assert.equal(isPinPending("221"), false);
});

test("mock gateway: exception and denied permission leave no pending feedback", async () => {
  const previousError = console.error;
  console.error = () => {};
  try {
    assert.equal(await execute("223", true, { syncSinglePin: async () => { throw new Error("offline"); } }), false);
    assert.equal(isPinPending("223"), false);
  } finally { console.error = previousError; }
  let calls = 0;
  setActiveAuthUserSnapshot({ id: "restricted", username: "restricted", displayName: "Restricted", role: "member", status: "active", permissions: { allowedViews: [], deviceAccess: { mode: "all", groups: [], segmentIds: [], compositeDeviceIds: [] }, canControlOutputs: false, canExecuteMacros: false, canUseVoiceCommands: false, canEditHardwareConfig: false } });
  try {
    assert.equal(await execute("224", true, { syncSinglePin: async () => { calls++; return true; } }), false);
    assert.equal(calls, 0);
    assert.equal(isPinPending("224"), false);
  } finally { setActiveAuthUserSnapshot(null); }
});
