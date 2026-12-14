import assert from "node:assert/strict";
import { test } from "node:test";
import { listeningState } from "../features/settings/components/voice-commands-section/listeningState.ts";
import {
  createActionRow,
  describeVoiceAction,
} from "../features/settings/components/voice-commands-section/voiceActions.ts";

const waiting = {
  running: false,
  status: "stopped",
  desired: true,
  needsPermission: false,
  hasActiveModel: true,
};

test("a saved background request is never displayed as live microphone capture", () => {
  assert.equal(listeningState(waiting), "waiting");
  assert.equal(listeningState({ ...waiting, desired: false }), "off");
  assert.equal(listeningState({ ...waiting, needsPermission: true }), "permission");
  assert.equal(listeningState({ ...waiting, hasActiveModel: false }), "no_model");
  assert.equal(listeningState({ ...waiting, status: "listening" }), "waiting");
  for (const status of ["starting", "paused", "battery_paused", "error", "listening"]) {
    assert.equal(listeningState({ ...waiting, running: true, status }), status);
  }
  assert.equal(
    listeningState({ ...waiting, running: true, desired: false, status: "listening" }),
    "listening",
  );
});

test("identical draft actions have independent identity outside the persisted payload", () => {
  const action = { targetPin: "12", actionOn: true };
  const first = createActionRow(action);
  const second = createActionRow(action);
  assert.notEqual(first.key, second.key);
  const key = second.key;
  second.action.actionOn = false;
  assert.equal(second.key, key);
  assert.deepEqual(first.action, { targetPin: "12", actionOn: true });
  assert.deepEqual(second.action, { targetPin: "12", actionOn: false });
});

test("voice action summaries describe the requested state and distinguish missing targets", () => {
  const describe = (action) =>
    describeVoiceAction(action, [{ pin: "12", title: "چراغ" }], [{ id: "night", title: "شب" }]);
  assert.equal(describe({ targetPin: "12", actionOn: true }), "چراغ: روشن");
  assert.equal(describe({ targetPin: "12", actionOn: false }), "چراغ: خاموش");
  assert.equal(describe({ targetMacro: "night" }), "ماکرو: شب");
  assert.match(describe({ targetPin: "9", actionOn: false }), /در دسترس نیست/);
  assert.match(describe({ targetMacro: "gone" }), /در دسترس نیست/);
});
