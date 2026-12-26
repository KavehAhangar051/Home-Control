import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareNativePermissionsPlugin } from "../scripts/native/android-runtime-permissions.mjs";
import {
  prepareDailyIconAlarmReceiver,
  prepareDailyIconShortcutsPlugin,
} from "../scripts/native/daily-icon-shortcuts.mjs";

const PACKAGE = "com.example.nonvoice";

// Non-voice methods that must survive the Phase 8A split of android-runtime-permissions.
const KEPT_PERMISSION_METHODS = [
  "checkPermissions",
  "requestPermission",
  "openAppSettings",
  "getDeviceInfo",
  "getLocalNetworkInfo",
  "discoverLocalEspHosts",
  "isIgnoringBatteryOptimizations",
  "requestBatteryOptimizationExemption",
  "openOemBackgroundSettings",
  "openExternalUrl",
  "showNotification",
];

// Voice methods removed with the legacy Vosk/Sherpa/Silero/always-on stack.
const REMOVED_VOICE_METHODS = [
  "startSpeechRecognition",
  "stopSpeechRecognition",
  "cancelSpeechRecognition",
  "isSpeechRecognitionAvailable",
  "getSpeechModels",
  "warmupSpeechModel",
  "pickSherpaModel",
  "getSileroVadState",
  "startAlwaysOnVoice",
  "stopAlwaysOnVoice",
  "getAlwaysOnVoiceState",
  "updateAlwaysOnVoiceConfig",
  "drainPendingAlwaysOnTranscripts",
];

describe("Android native generators after legacy voice removal", () => {
  it("keeps every non-voice permission, device, network, battery and notification method", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "native-nonvoice-"));

    try {
      await prepareNativePermissionsPlugin(dir, PACKAGE);
      const plugin = await readFile(path.join(dir, "AndroidRuntimePermissionsPlugin.java"), "utf8");

      for (const method of KEPT_PERMISSION_METHODS) {
        assert.match(plugin, new RegExp(`public void ${method}\\(PluginCall call\\)`), method);
      }

      for (const method of REMOVED_VOICE_METHODS) {
        assert.doesNotMatch(plugin, new RegExp(`\\b${method}\\b`), method);
      }

      assert.match(
        plugin,
        /alias = "microphone", strings = \{ Manifest\.permission\.RECORD_AUDIO \}/,
      );
      assert.doesNotMatch(
        plugin,
        /org\.vosk|com\.k2fsa|SpeechRecognizer|AlwaysOnVoiceService|ClosedVoiceDispatch|KotlinVoicePlugin/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("still generates the daily icon shortcut plugin and alarm receiver", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "native-dailyicon-"));

    try {
      await prepareDailyIconShortcutsPlugin(dir, PACKAGE);
      await prepareDailyIconAlarmReceiver(dir, PACKAGE);
      const files = await readdir(dir);

      assert.ok(files.includes("DailyIconAlarmReceiver.java"), files.join(", "));
      const receiver = await readFile(path.join(dir, "DailyIconAlarmReceiver.java"), "utf8");
      assert.match(receiver, /class DailyIconAlarmReceiver/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
