import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { DEFAULT_VOICE_SAFETY_POLICY } from "../features/iot/services/voiceSafetyGate.ts";
import { buildHomeContextBiasPhrases } from "../features/iot/utils/voiceBiasBuilder.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relPath) {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

const BRIDGE = "features/iot/hooks/useTinyAsrLiveBridge.ts";
const BUTTON = "features/settings/components/android-section/AndroidVoiceButton.tsx";
const MOUNT_FILES = [
  "features/dashboard/components/layout/MobileDockNav.tsx",
  "components/MasterHeader/QuickAccessControls/VerticalControls.tsx",
  "components/MasterHeader/VerticalHeader/index.tsx",
];

describe("voice bias builder: real home entity phrases", () => {
  it("prioritizes the wake phrase, then devices, groups, rooms and segments", () => {
    const phrases = buildHomeContextBiasPhrases({
      wakePhrase: "هی خانه",
      devices: ["چراغ پذیرایی"],
      groups: ["پذیرایی"],
      rooms: ["آشپزخانه"],
      segments: ["پنکه سقفی"],
    });

    assert.equal(phrases[0], "هی خانه");
    assert.ok(phrases.indexOf("چراغ پذیرایی") < phrases.indexOf("پذیرایی"));
    assert.ok(phrases.indexOf("پذیرایی") < phrases.indexOf("آشپزخانه"));
    assert.ok(phrases.indexOf("آشپزخانه") < phrases.indexOf("پنکه سقفی"));
    assert.ok(phrases.includes("روشن"));
    assert.ok(phrases.includes("خاموش"));
  });

  it("trims, collapses whitespace and deduplicates", () => {
    const phrases = buildHomeContextBiasPhrases({
      devices: ["  چراغ   پذیرایی ", "چراغ پذیرایی", "چراغ پذیرایی"],
    });

    assert.equal(phrases.filter((phrase) => phrase === "چراغ پذیرایی").length, 1);
    assert.equal(phrases[0], "چراغ پذیرایی");
  });

  it("rejects empty, single-character and overlong phrases", () => {
    const longName = "د".repeat(60);
    const phrases = buildHomeContextBiasPhrases({
      devices: ["", "   ", "ا", longName, "لامپ"],
    });

    assert.equal(phrases.includes(""), false);
    assert.equal(phrases.includes("ا"), false);
    assert.equal(phrases.includes(longName), false);
    assert.ok(phrases.includes("لامپ"));
  });

  it("caps the result at 64 phrases with the wake phrase first", () => {
    const devices = Array.from({ length: 90 }, (_, index) => `دستگاه شماره ${index}`);
    const phrases = buildHomeContextBiasPhrases({ wakePhrase: "هی خانه", devices });

    assert.equal(phrases.length, 64);
    assert.equal(phrases[0], "هی خانه");
  });
});

describe("voice safety default stays locked", () => {
  it("keeps DEFAULT_VOICE_SAFETY_POLICY.liveDispatchUnlocked false with no targets", () => {
    assert.equal(DEFAULT_VOICE_SAFETY_POLICY.liveDispatchUnlocked, false);
    assert.deepEqual([...DEFAULT_VOICE_SAFETY_POLICY.authorizedTargets], []);
  });
});

describe("TinyASR live bridge contract", () => {
  it("contains no Web speech, capture, or legacy engine references", () => {
    const bridge = read(BRIDGE);

    for (const token of [
      "SpeechRecognition",
      "webkitSpeechRecognition",
      "getUserMedia",
      "AudioWorklet",
      "vosk",
      "sherpa",
      "closed-voice-dispatch",
    ]) {
      assert.equal(bridge.includes(token), false, `bridge must not contain ${token}`);
    }
  });

  it("gates every native effect behind isAndroidNativePlatform()", () => {
    const bridge = read(BRIDGE);

    assert.match(bridge, /isAndroidNativePlatform\(\)/);
    assert.match(bridge, /if \(!isAndroid\) \{\s*return;/);
    assert.match(bridge, /subscribeTinyAsrSimulationStatus/);
    assert.match(bridge, /evaluateVoiceCommandSafety/);
    assert.match(bridge, /executeVoiceCommand/);
    assert.match(bridge, /buildHomeContextBiasPhrases/);
    assert.match(bridge, /setTinyAsrContextBiasPhrases/);
    assert.match(bridge, /hc_voice_live_dispatch_opt_in/);
    assert.match(bridge, /liveDispatchUnlocked: ctx\.prefs\.liveDispatchOptIn/);
  });

  it("exposes setContextBiasPhrases in the native plugin and TS surface", () => {
    const manager = read("scripts/native/tinyasr-model-manager.mjs");
    const simulation = read("lib/capacitor/tinyasr-simulation.ts");

    assert.match(manager, /public void setContextBiasPhrases\(PluginCall call\)/);
    assert.match(manager, /updateCustomBiasPhrases/);
    assert.match(manager, /obj\.put\("biasPhraseCount", controller\.activeBiasPhraseCount\(\)\)/);
    assert.match(simulation, /setContextBiasPhrases\(options:/);
    assert.match(simulation, /setTinyAsrContextBiasPhrases/);
    assert.match(simulation, /biasPhraseCount\?: number/);
  });
});

describe("Android voice quick button mounting", () => {
  it("mounts the button lazily, client-only, behind Android and voice permission gates", () => {
    for (const relPath of MOUNT_FILES) {
      const source = read(relPath);

      assert.match(source, /createRetryableLazy/, `${relPath} must use createRetryableLazy`);
      assert.match(source, /clientOnly: true/, `${relPath} must be clientOnly`);
      assert.match(source, /AndroidVoiceButton/, `${relPath} must mount AndroidVoiceButton`);
      assert.match(
        source,
        /isAndroidNative && canUseVoice/,
        `${relPath} must gate on Android + canUseVoice`,
      );
    }
  });

  it("keeps the button free of headings and legacy speech APIs", () => {
    const button = read(BUTTON);

    assert.doesNotMatch(button, /<h[1-6][\s>]/);
    for (const token of ["SpeechRecognition", "getUserMedia", "AudioWorklet", "vosk", "sherpa"]) {
      assert.equal(button.includes(token), false, `button must not contain ${token}`);
    }
    assert.match(button, /startTinyAsrPtt/);
    assert.match(button, /stopTinyAsrPtt/);
    assert.match(button, /isAndroidTinyAsrAvailable\(\)/);
  });

  it("mounts the live bridge host only on Android with voice permission", () => {
    const main = read("features/dashboard/components/layout/DashboardMain.tsx");

    assert.match(main, /TinyAsrLiveBridgeHost/);
    assert.match(main, /createRetryableLazy/);
    assert.match(main, /isAndroidNative && canUseVoice && <TinyAsrLiveBridgeHost/);
  });
});
