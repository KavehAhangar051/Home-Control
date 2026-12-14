import assert from "node:assert/strict";
import { test } from "node:test";
import { validateVoiceCommandPhrase } from "../features/iot/utils/voiceIntentMatching.ts";
import { listeningState } from "../features/settings/components/voice-commands-section/listeningState.ts";
import {
  createActionRow,
  voiceActionPreview,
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

const preview = (actions, expanded = false) =>
  voiceActionPreview(
    actions,
    [{ pin: "12", title: "چراغ" }],
    [{ id: "night", title: "شب" }],
    expanded,
  );

test("voice cards distinguish device states, macros and empty commands", () => {
  assert.deepEqual(preview([]), { visible: [], extraCount: 0, hiddenMissing: 0 });
  const { visible, extraCount } = preview([
    { targetPin: "12", actionOn: true },
    { targetPin: "12", actionOn: false },
    { targetMacro: "night" },
  ]);
  assert.equal(extraCount, 0);
  assert.deepEqual(
    visible.map((item) => [item.name, item.label, item.missing]),
    [
      ["چراغ", "روشن", false],
      ["چراغ", "خاموش", false],
      ["شب", "ماکرو", false],
    ],
  );
});

test("collapsed cards keep duplicates and flag inaccessible targets beyond the preview", () => {
  const light = { targetPin: "12", actionOn: true };
  const actions = [
    light,
    light,
    { targetPin: "9" },
    { targetMacro: "gone" },
    light,
    { targetPin: "8" },
  ];
  const compact = preview(actions);
  assert.deepEqual(
    compact.visible.map((item) => item.position),
    [0, 1, 2],
  );
  assert.equal(compact.visible[2].missing, true);
  assert.match(compact.visible[2].name, /9/);
  assert.equal(compact.extraCount, 3);
  assert.equal(compact.hiddenMissing, 2);
  const full = preview(actions, true);
  assert.equal(full.hiddenMissing, 0);
  assert.equal(full.visible.length, 6);
  assert.equal(full.visible[3].label, "در دسترس نیست");
  assert.equal(full.visible[3].missing, true);
  assert.deepEqual(full.visible.slice(0, 3), compact.visible);
});

const savedCommands = [
  { id: "one", phrase: "نور کم یکی", matchingMode: "exact" },
  { id: "two", phrase: "حالت شب", matchingMode: "semantic" },
];

test("new voice commands reject equivalent spellings across matching modes", () => {
  for (const phrase of ["حالت شب", "  حالت   شب  ", "حالت‌ شب", "حالت‌شب", "نُور كم يكي!"]) {
    assert.equal(validateVoiceCommandPhrase(phrase, savedCommands, null), "duplicate", phrase);
  }
  assert.equal(
    validateVoiceCommandPhrase("Night 2", [{ id: "n", phrase: "NIGHT ۲" }], null),
    "duplicate",
  );
});

test("voice command edits exclude only the current id and never use fuzzy matching", () => {
  assert.equal(validateVoiceCommandPhrase("حالت شب", savedCommands, "two"), null);
  assert.equal(validateVoiceCommandPhrase("حالت‌شب", savedCommands, "one"), "duplicate");
  assert.equal(validateVoiceCommandPhrase("حالت شبانه", savedCommands, null), null);
  assert.equal(validateVoiceCommandPhrase("خانه", [{ id: "h", phrase: "خونه" }], null), null);
  assert.equal(validateVoiceCommandPhrase(" ‌  ! ", savedCommands, null), "empty");
});
