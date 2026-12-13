import assert from "node:assert/strict";
import { test } from "node:test";
import { usePreferencesStore } from "../features/iot/hooks/usePreferencesStore.ts";
import { setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";
import {
  readVoiceJournal,
  reconcileVoiceCommands,
  saveVoiceEdits,
  voiceScope,
} from "../features/iot/services/voiceCommandJournal.ts";
import { buildNativeVoiceRoutes } from "../features/iot/services/nativeVoiceRoutes.ts";
import { buildVoskGrammarHints } from "../features/iot/utils/voiceIntentMatching.ts";

const segment = { pin: "5", type: "switch", title: "چراغ", group: "اتاق", auto_off: 10 };
const command = { id: "a", phrase: "شب بخیر", actions: [{ targetPin: "5", actionOn: false }] };

test("persist voice edits and tombstones across stale Worker reads, isolated by account", () => {
  const storage = new Map();
  const previous = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, val) => storage.set(key, val),
    },
  };
  try {
    setActiveAuthUserSnapshot({ id: "one" });
    storage.set(voiceScope(), "broken");
    assert.equal(readVoiceJournal(), null);
    const old = { ...command, phrase: "قبلی" };
    const other = { ...command, id: "b" };
    assert.equal(saveVoiceEdits([old], [command]), true);
    assert.deepEqual(readVoiceJournal().commands, [command]);
    assert.deepEqual(reconcileVoiceCommands([old, other]), [command, other]);
    assert.deepEqual(readVoiceJournal().pending, ["a"]);
    reconcileVoiceCommands([command, other]);
    assert.deepEqual(readVoiceJournal().pending, []);
    saveVoiceEdits([command, other], [other]);
    setActiveAuthUserSnapshot({ id: "two" });
    assert.equal(readVoiceJournal(), null);
    setActiveAuthUserSnapshot({ id: "one" });
    assert.deepEqual(reconcileVoiceCommands([command, other]), [other]);
    reconcileVoiceCommands([other]);
    assert.deepEqual(readVoiceJournal().pending, []);
    globalThis.window.localStorage.setItem = () => {
      throw new Error("quota");
    };
    assert.equal(saveVoiceEdits([other], []), false);
    assert.deepEqual(reconcileVoiceCommands([other]), []);
  } finally {
    setActiveAuthUserSnapshot(null);
    globalThis.window = previous;
  }
});

test("zero custom commands still restrict Vosk and reserve unknown", () => {
  const input = {
    segments: [segment],
    groupNames: ["اتاق"],
    macroNames: ["خواب"],
    wakeWord: "هی خانه",
    voiceCommands: [],
  };
  const hints = buildVoskGrammarHints(input);
  for (const word of [
    "هی خانه",
    "چراغ",
    "اتاق",
    "خواب",
    "روشن کن",
    "خاموش کن",
    "باز کن",
    "ببند",
    "درصد",
  ])
    assert.ok(hints.includes(word), word);
  assert.ok(hints.length <= 220);
  assert.equal(hints.at(-1), "[unk]");
  hints.pop();
  assert.equal(buildVoskGrammarHints(input).at(-1), "[unk]");
});

test("closed routes preserve digital timers and never partially dispatch unauthorized actions", () => {
  const invalid = {
    ...command,
    phrase: "همه",
    actions: [...command.actions, { targetPin: "6", actionOn: true }],
  };
  const routes = buildNativeVoiceRoutes([segment], ["اتاق"], [], [command, invalid]);
  assert.deepEqual(routes.find((r) => r.phrase === command.phrase).actions, [
    { pin: "5", state: false, timer: 10 },
  ]);
  assert.ok(routes.some((r) => r.phrase === "اتاق روشن کن"));
  assert.ok(!routes.some((r) => r.phrase === invalid.phrase));
  assert.deepEqual(buildNativeVoiceRoutes([{ ...segment, type: "input" }], [], [], [command]), []);
});

test("v16 applies voice defaults once without opting into closed-task listening", () => {
  const { migrate, version } = usePreferencesStore.persist.getOptions();
  assert.equal(version, 16);
  const choices = {
    alwaysOnVoiceEnabled: false,
    alwaysOnWakeWordEnabled: false,
    alwaysOnWakeWord: "سلام خانه",
    alwaysOnSensitivity: "balanced",
    alwaysOnContinueWhenAppClosed: false,
    voskGrammarBiasEnabled: false,
  };
  const upgraded = migrate(choices, 15);
  assert.equal(upgraded.alwaysOnVoiceEnabled, true);
  assert.equal(upgraded.alwaysOnWakeWordEnabled, true);
  assert.equal(upgraded.alwaysOnWakeWord, "هی خانه");
  assert.equal(upgraded.alwaysOnSensitivity, "quiet");
  assert.equal(upgraded.alwaysOnContinueWhenAppClosed, false);
  assert.equal(upgraded.voskGrammarBiasEnabled, false);
  for (const v of [16, 17]) {
    const restored = migrate(choices, v);
    for (const [key, value] of Object.entries(choices)) assert.equal(restored[key], value);
  }
});

test("pre-auth edits and tombstones survive in a deterministic isolated local scope", () => {
  const storage = new Map();
  const previous = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, val) => storage.set(key, val),
    },
  };
  try {
    setActiveAuthUserSnapshot(null);
    const key = voiceScope();
    assert.ok(key);
    assert.equal(saveVoiceEdits([], [command]), true);
    assert.deepEqual(JSON.parse(storage.get(key)).commands, [command]);
    setActiveAuthUserSnapshot({ id: ":local" });
    assert.notEqual(voiceScope(), key);
    assert.equal(readVoiceJournal(), null);
    setActiveAuthUserSnapshot(null);
    assert.equal(voiceScope(), key);
    assert.deepEqual(readVoiceJournal().commands, [command]);
    assert.equal(saveVoiceEdits([command], []), true);
    assert.deepEqual(reconcileVoiceCommands([command]), []);
  } finally {
    setActiveAuthUserSnapshot(null);
    globalThis.window = previous;
  }
});
