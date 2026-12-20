import assert from "node:assert/strict";
import { test } from "node:test";
import { matchWakeWord } from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { executeCloudflareInitSync } from "../features/iot/hooks/achaemenidState/core/cloudflareSyncCoordinator.ts";
import { resetOfflineWorkspace, useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { usePreferencesStore } from "../features/iot/hooks/usePreferencesStore.ts";
import { buildNativeVoiceRoutes } from "../features/iot/services/nativeVoiceRoutes.ts";
import {
  readVoiceJournal,
  reconcileVoiceCommands,
  saveVoiceEdits,
  voiceScope,
} from "../features/iot/services/voiceCommandJournal.ts";
import { buildVoskGrammarHints } from "../features/iot/utils/voiceIntentMatching.ts";
import { setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";
import {
  hasAndroidLocalSpeechModel,
  needsSherpaEngineSwitch,
} from "../lib/capacitor/android-permissions.ts";
import { STORAGE_KEYS } from "../lib/contracts/storageContracts.ts";
import {
  hydrateLocalStorageVault,
  isTrackedLocalKvKey,
  readKvSync,
  resetKvMemoryForTesting,
} from "../lib/localDb/indexedKv.ts";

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
    actions: [...command.actions, { targetPin: "26", actionOn: true }],
  };
  const routes = buildNativeVoiceRoutes([segment], ["اتاق"], [], [command, invalid]);
  assert.deepEqual(routes.find((r) => r.phrase === command.phrase).actions, [
    { pin: "5", state: false, timer: 10 },
  ]);
  assert.ok(routes.some((r) => r.phrase === "اتاق روشن کن"));
  assert.ok(!routes.some((r) => r.phrase === invalid.phrase));
  assert.deepEqual(buildNativeVoiceRoutes([{ ...segment, type: "input" }], [], [], [command]), []);
});

test("closed voice routes prefer the selected macro when a stale pin is also present", () => {
  const macro = {
    id: "sleep",
    title: "حالت خواب",
    actions: [{ targetPin: "5", actionOn: false }],
  };
  const custom = {
    id: "custom-sleep",
    phrase: "شب آرام",
    actions: [{ targetMacro: "sleep", targetPin: "5", actionOn: true }],
  };

  const routes = buildNativeVoiceRoutes([segment], [], [macro], [custom]);
  assert.deepEqual(
    routes.find((route) => route.phrase === "شب آرام")?.actions,
    [{ pin: "5", state: false, timer: 10 }],
  );
});

test("v17 applies voice defaults once without opting into closed-task listening", () => {
  const { migrate, version } = usePreferencesStore.persist.getOptions();
  assert.equal(version, 17);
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
  assert.equal(upgraded.swipeGroupNavigationEnabled, false);
  const swipeEnabled = migrate({ ...choices, swipeGroupNavigationEnabled: true }, 16);
  assert.equal(swipeEnabled.swipeGroupNavigationEnabled, true);
  for (const v of [17, 18]) {
    const restored = migrate(choices, v);
    for (const [key, value] of Object.entries(choices)) assert.equal(restored[key], value);
  }
});

function installWebView(t) {
  const values = new Map();
  const previous = globalThis.window;
  const localStorage = {
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  resetKvMemoryForTesting();
  globalThis.window = {
    localStorage,
    addEventListener() {},
    // Simulate process death before either idle callbacks or database opens complete.
    requestIdleCallback: () => 1,
    cancelIdleCallback() {},
    indexedDB: { open: () => ({}) },
  };
  t.after(() => {
    setActiveAuthUserSnapshot(null);
    globalThis.window = previous;
    resetKvMemoryForTesting();
    useIoTStore.setState({ voiceCommands: [] });
  });
  return localStorage;
}

function databaseWithPreferences(value) {
  const request = (result) => {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  };
  const getAll = () => request([{ key: STORAGE_KEYS.PREFERENCES, value }]);
  return { open: () => request({ transaction: () => ({ objectStore: () => ({ getAll }) }) }) };
}

test("swipe-away before any asynchronous flush restores the synchronous preferences over stale IDB", async (t) => {
  const storage = installWebView(t);
  const { PREFERENCES, PREFERENCES_MIRROR } = STORAGE_KEYS;
  const prefs = usePreferencesStore.getState();
  assert.equal(isTrackedLocalKvKey(PREFERENCES_MIRROR), false);
  usePreferencesStore.setState({ alwaysOnSensitivity: "balanced" });
  const stale = storage.getItem(PREFERENCES_MIRROR);
  assert.equal(JSON.parse(stale).state.alwaysOnSensitivity, "balanced");
  const choices = {
    alwaysOnWakeWord: "سلام خانه",
    alwaysOnSensitivity: "noisy",
    alwaysOnVoiceEnabled: false,
    alwaysOnContinueWhenAppClosed: true,
    voskGrammarBiasEnabled: false,
  };
  for (const [key, value] of Object.entries(choices)) {
    prefs.setVoicePreference(key, value);
    assert.equal(JSON.parse(readKvSync(PREFERENCES)).state[key], value);
    assert.equal(readKvSync(PREFERENCES), storage.getItem(PREFERENCES_MIRROR));
  }
  const latest = storage.getItem(PREFERENCES_MIRROR);
  resetKvMemoryForTesting();
  const adapter = usePreferencesStore.persist.getOptions().storage;
  assert.equal(adapter.getItem(PREFERENCES).state.alwaysOnSensitivity, "noisy");
  const result = await hydrateLocalStorageVault({
    indexedDbFactory: databaseWithPreferences(stale),
    legacyStorage: storage,
    opfsDirectory: null,
  });
  assert.equal(result.hydratedCount, 1);
  assert.equal(readKvSync(PREFERENCES), stale);
  assert.equal(storage.getItem(PREFERENCES_MIRROR), latest);
  await usePreferencesStore.persist.rehydrate();
  for (const [key, value] of Object.entries(choices))
    assert.equal(usePreferencesStore.getState()[key], value);
  storage.setItem(PREFERENCES_MIRROR, JSON.stringify({ ...JSON.parse(latest), revision: 0 }));
  assert.equal(adapter.getItem(PREFERENCES).state.alwaysOnSensitivity, "balanced");
  storage.setItem(PREFERENCES_MIRROR, "{bad");
  assert.equal(adapter.getItem(PREFERENCES).state.alwaysOnSensitivity, "balanced");
  storage.setItem(PREFERENCES_MIRROR, latest);
  usePreferencesStore.persist.clearStorage();
  assert.equal(storage.getItem(PREFERENCES_MIRROR), null);
  assert.equal(readKvSync(PREFERENCES), null);
});

test("a denied mirror still updates KV immediately without throwing", (t) => {
  const storage = installWebView(t);
  storage.setItem = () => {
    throw new Error("quota");
  };
  usePreferencesStore.getState().setVoicePreference("alwaysOnWakeWord", "هی خانه");
  assert.equal(JSON.parse(readKvSync(STORAGE_KEYS.PREFERENCES)).state.alwaysOnWakeWord, "هی خانه");
});

test("local to authenticated hydration merges pending edits and tombstones once without leaking to the next account", (t) => {
  const storage = installWebView(t);
  const existing = { ...command, id: "b" };
  const deleted = { ...command, id: "c" };
  const edited = { ...command, phrase: "جدید" };
  setActiveAuthUserSnapshot({ id: ":local" });
  const target = voiceScope();
  reconcileVoiceCommands([command, existing, deleted]);
  setActiveAuthUserSnapshot(null);
  const local = voiceScope();
  assert.notEqual(local, target);
  saveVoiceEdits([command, deleted], [edited]);
  assert.deepEqual(JSON.parse(storage.getItem(local)).pending, ["a", "c"]);
  setActiveAuthUserSnapshot({ id: ":local" });
  assert.deepEqual(useIoTStore.getState().voiceCommands, [edited, existing]);
  assert.deepEqual(readVoiceJournal().pending, ["a", "c"]);
  assert.equal(storage.getItem(local), null);
  assert.deepEqual(reconcileVoiceCommands([command, existing, deleted]), [edited, existing]);
  setActiveAuthUserSnapshot(null);
  setActiveAuthUserSnapshot({ id: "different" });
  assert.deepEqual(useIoTStore.getState().voiceCommands, []);
  assert.equal(readVoiceJournal(), null);
});

test("a first login retains in-memory pre-auth commands even without a local journal", (t) => {
  installWebView(t);
  useIoTStore.setState({ voiceCommands: [command] });
  setActiveAuthUserSnapshot({ id: "first" });
  assert.deepEqual(useIoTStore.getState().voiceCommands, [command]);
  assert.deepEqual(readVoiceJournal(), { commands: [command], pending: ["a"] });
  setActiveAuthUserSnapshot({ id: "next" });
  assert.deepEqual(useIoTStore.getState().voiceCommands, []);
});

for (const enabled of [true, false]) {
  test(`empty fallback restores voice journal when ${enabled ? "offline" : "Cloudflare is disabled"}`, async (t) => {
    installWebView(t);
    setActiveAuthUserSnapshot({ id: "offline" });
    useIoTStore.getState().setVoiceCommands([command]);
    useIoTStore.setState({ voiceCommands: [], segments: [segment] });
    const result = await executeCloudflareInitSync({
      configLocalCacheEnabled: false,
      isCloudflareEnabled: () => enabled,
      isOnline: () => !enabled,
      isBypassed: () => false,
      clearLocalCache() {},
      fetchConfig: assert.fail,
      onResetEmptyState: resetOfflineWorkspace,
      onBumpRemoteEpoch() {},
      onSyncStatus() {},
      onReady() {},
    });
    assert.equal(result.kind, "empty_fallback");
    assert.deepEqual(useIoTStore.getState().segments, []);
    assert.deepEqual(useIoTStore.getState().voiceCommands, [command]);
    assert.deepEqual(readVoiceJournal().pending, ["a"]);
  });
}

test("a failed migration retains the source until a durable copy exists and isolates the next sign-in", (t) => {
  const storage = installWebView(t);
  const local = voiceScope();
  useIoTStore.getState().setVoiceCommands([command]);
  const stored = storage.getItem(local);
  assert.ok(stored);
  storage.setItem = () => {
    throw new Error("quota");
  };
  setActiveAuthUserSnapshot({ id: "limited-storage" });
  assert.equal(storage.getItem(local), stored);
  assert.deepEqual(useIoTStore.getState().voiceCommands, [command]);
  setActiveAuthUserSnapshot(null);
  setActiveAuthUserSnapshot({ id: "another-account" });
  assert.deepEqual(useIoTStore.getState().voiceCommands, []);
  setActiveAuthUserSnapshot({ id: "limited-storage" });
  assert.deepEqual(readVoiceJournal().commands, [command]);
});

test("continuous default and custom wake prefixes preserve the command boundary", () => {
  for (const [text, wake, remainder] of [
    ["هی خانهآباژور روشن", "هی خانه", "آباژور روشن"],
    ["هیخانهچراغ", "هی خانه", "چراغ"],
    ["هی خونهچراغ روشن", "هی خانه", "چراغ روشن"],
    ["دستیارچراغ روشن", "دستیار", "چراغ روشن"],
    ["سارالامپ روشن", "سارا", "لامپ روشن"],
    ["ثارالامپ روشن", "سارا", "لامپ روشن"],
    ["سلامسارالامپ", "سلام سارا", "لامپ"],
    ["هی خانه و چراغ روشن", "هی خانه", "چراغ روشن"],
    ["سارای چراغ روشن", "سارا", "چراغ روشن"],
    ["هی خانه یک چراغ", "هی خانه", "یک چراغ"],
    ["هی خونه", "هی خانه", ""],
  ])
    assert.deepEqual(matchWakeWord(text, wake), { matched: true, remainder }, text);
  for (const [text, wake] of [
    ["هیچیز روشن", "هی"],
    ["ساراب روشن", "سارا"],
    ["ناسارالامپ روشن", "سارا"],
    ["چراغ روشن", "هی خانه"],
  ]) {
    assert.deepEqual(matchWakeWord(text, wake), { matched: false, remainder: "" }, text);
  }
});

test("fuzzy and glued single breaths resolve to the same exact authorized closed route", () => {
  const routes = buildNativeVoiceRoutes([segment], [], [], []);
  for (const text of ["ای خانه چراغ روشن", "هی خونه چراغ روشن", "هی خانهچراغ روشن"]) {
    const result = matchWakeWord(text, "هی خانه");
    assert.equal(result.matched, true, text);
    assert.deepEqual(
      routes.find((r) => r.phrase === result.remainder)?.actions,
      [{ pin: "5", state: true, timer: 10 }],
      text,
    );
  }
});

test("continuous grammar uses spare capacity only and keeps [unk] last", () => {
  const input = {
    wakeWord: "سارا",
    segments: [segment, { type: "input", title: "سنسور" }],
    groupNames: ["اتاق"],
    voiceCommands: [command],
  };
  const hints = buildVoskGrammarHints(input);
  for (const phrase of ["سارا چراغ", "سارا اتاق", "سارا شب بخیر"])
    assert.ok(hints.includes(phrase), phrase);
  assert.ok(!hints.includes("سارا سنسور"));
  const defaults = buildVoskGrammarHints({ ...input, wakeWord: "هی خانه", voiceCommands: [] });
  assert.ok(defaults.includes("هی خانه چراغ"));
  const capped = buildVoskGrammarHints({ ...input, maxEntries: 32 });
  assert.equal(capped.length, 32);
  assert.equal(capped.at(-1), "[unk]");
});

test("wake replay and armed second breaths preserve the same WebView and closed command", () => {
  const routes = buildNativeVoiceRoutes([segment], [], [], []);
  for (const label of ["هی خانه", "سارا"]) {
    const command = "چراغ روشن";
    assert.deepEqual(matchWakeWord(label, label), { matched: true, remainder: "" });
    assert.equal(matchWakeWord(command, label).matched, false);
    for (const webText of [label + command, `${label} ${command}`]) {
      const verified = matchWakeWord(webText, label);
      assert.deepEqual(verified, { matched: true, remainder: command });
      assert.deepEqual(routes.find((r) => r.phrase === verified.remainder)?.actions, [
        { pin: "5", state: true, timer: 10 },
      ]);
      assert.equal(
        routes.some((r) => r.phrase === webText),
        false,
      );
    }
  }
});

test("Sherpa-only listening is available only after engine selection on a capable APK", () => {
  const state = {
    activeEngine: "sherpa",
    supportsRecognition: true,
    models: [{ id: "rizeh", kind: "nemo_ctc", active: true }],
  };
  assert.equal(hasAndroidLocalSpeechModel(false, state), true);
  assert.equal(
    hasAndroidLocalSpeechModel(false, { ...state, supportsRecognition: undefined }),
    false,
  );
  assert.equal(hasAndroidLocalSpeechModel(false, { ...state, activeEngine: "vosk" }), false);
  assert.equal(hasAndroidLocalSpeechModel(false, { ...state, models: [{ active: false }] }), false);
  assert.equal(hasAndroidLocalSpeechModel(false, { ...state, models: [] }), false);
  assert.equal(hasAndroidLocalSpeechModel(true, { ...state, activeEngine: "vosk" }), true);
  assert.equal(hasAndroidLocalSpeechModel(true, null), true);
});

test("Sherpa activation repairs a stranded engine only on capable APKs without active Vosk", () => {
  const sherpa = { activeEngine: "vosk", supportsRecognition: true, models: [{ active: true }] };
  assert.equal(needsSherpaEngineSwitch(sherpa, false), true);
  assert.equal(needsSherpaEngineSwitch(sherpa, true), false);
  assert.equal(needsSherpaEngineSwitch({ ...sherpa, activeEngine: "sherpa" }, false), false);
  assert.equal(
    needsSherpaEngineSwitch({ ...sherpa, supportsRecognition: undefined }, false),
    false,
  );
  assert.equal(needsSherpaEngineSwitch({ ...sherpa, models: [{ active: false }] }, false), false);
  assert.equal(hasAndroidLocalSpeechModel(false, { ...sherpa, models: [] }), false);
});
