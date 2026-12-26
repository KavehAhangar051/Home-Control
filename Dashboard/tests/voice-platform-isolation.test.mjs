import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// Phase 8B: Android is the only platform with an active Voice AI surface. Web and iOS
// must not ship any voice button, card, recognizer, worklet, or model reference.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SCANNED_DIRS = ["app", "components", "features", "lib"];
const SCANNED_FILES = ["scripts/prepare-ios.mjs"];

// Web/iOS speech and audio APIs and removed modules. None may appear in shipped source.
const FORBIDDEN_EVERYWHERE = [
  "webkitSpeechRecognition",
  "IOSSpeechRecognition",
  "IosSpeechRecognition",
  "SpeechModelManager",
  "AlwaysOnVoiceCard",
  "SpeakerVerificationDisclosure",
  "useAlwaysOnVoiceBridge",
  "AlwaysOnVoiceBridge",
  "voiceAudioWorklet",
  "buildVoiceVadWorkletSource",
  "kotlin-voice",
  "speaker-verification",
  "voiceRecognitionHelpers",
  "iosVoiceRecognitionHelpers",
  "androidVoiceRecognitionHelpers",
  "useVoiceCommand",
  "getUserMedia",
  "MediaRecorder",
  "AudioWorklet",
  "libvosk",
  "sherpa-onnx",
  "NSMicrophoneUsageDescription",
  "NSSpeechRecognitionUsageDescription",
];

// Android-only model file names. Allowed only in the lazily loaded Android simulation panel.
const ANDROID_ONLY_MODEL_TOKENS = ["en-fa.tzf", "silero_vad.onnx", "libtinyasr_bridge"];

const ANDROID_PANEL =
  "features/settings/components/android-section/VoiceCommandsAndroidSection.tsx";

const REMOVED_FILES = [
  "components/MasterHeader/VoiceCommandButton/HorizontalVoiceButton.tsx",
  "components/MasterHeader/VoiceCommandButton/VerticalVoiceButton.tsx",
  "components/MasterHeader/VoiceCommandButton/index.tsx",
  "components/MasterHeader/VoiceCommandButton/useVoiceCommandHandler.ts",
  "components/MasterHeader/VoiceCommandButton/types.ts",
  "features/iot/hooks/useVoiceCommand.ts",
  "features/iot/hooks/voiceRecognitionHelpers.ts",
  "features/iot/hooks/iosVoiceRecognitionHelpers.ts",
  "features/iot/hooks/androidVoiceRecognitionHelpers.ts",
  "features/iot/hooks/useAlwaysOnVoiceBridge.ts",
  "features/iot/public/AlwaysOnVoiceBridge.ts",
  "features/iot/services/nativeVoiceRoutes.ts",
  "features/settings/components/voice-commands-section",
  "features/settings/public/VoiceCommandsSection.tsx",
  "lib/audio/voiceAudioWorklet.ts",
  "lib/capacitor/kotlin-voice.ts",
  "lib/capacitor/speaker-verification.ts",
];

// Pure Persian normalization and command-matching modules kept for Phase 9.
const KEPT_PURE_MODULES = [
  "components/MasterHeader/VoiceCommandButton/utils.ts",
  "components/MasterHeader/VoiceCommandButton/conversationalMatcher.ts",
  "features/iot/utils/voiceIntentMatching.ts",
];

function read(relPath) {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

function walk(relDir) {
  const out = [];
  const absDir = path.join(ROOT, relDir);
  for (const name of readdirSync(absDir)) {
    const rel = path.join(relDir, name);
    const abs = path.join(ROOT, rel);
    if (statSync(abs).isDirectory()) {
      out.push(...walk(rel));
    } else if (/\.(ts|tsx|mjs|js|json)$/.test(name)) {
      out.push(rel);
    }
  }
  return out;
}

function shippedSourceFiles() {
  return [...SCANNED_DIRS.flatMap((dir) => walk(dir)), ...SCANNED_FILES];
}

describe("Phase 8B: Web/iOS voice isolation", () => {
  it("contains zero forbidden Web/iOS voice symbols in shipped source", () => {
    const hits = [];
    for (const rel of shippedSourceFiles()) {
      const source = read(rel);
      for (const token of FORBIDDEN_EVERYWHERE) {
        if (source.includes(token)) hits.push(`${rel} -> ${token}`);
      }
    }
    assert.deepEqual(hits, [], `forbidden symbols found:\n${hits.join("\n")}`);
  });

  it("limits Android-only model file names to the lazy Android simulation panel", () => {
    const hits = [];
    for (const rel of shippedSourceFiles()) {
      if (rel === ANDROID_PANEL) continue;
      const source = read(rel);
      for (const token of ANDROID_ONLY_MODEL_TOKENS) {
        if (source.includes(token)) hits.push(`${rel} -> ${token}`);
      }
    }
    assert.deepEqual(hits, [], `Android-only tokens leaked:\n${hits.join("\n")}`);
  });

  it("deletes every Web/iOS voice file listed for removal", () => {
    for (const rel of REMOVED_FILES) {
      assert.equal(existsSync(path.join(ROOT, rel)), false, `${rel} must be removed`);
    }
  });

  it("keeps the pure Persian normalization and matching modules for Phase 9", () => {
    for (const rel of KEPT_PURE_MODULES) {
      assert.equal(existsSync(path.join(ROOT, rel)), true, `${rel} must remain`);
    }
  });

  it("keeps the iOS runtime check as a re-export shim, not a voice module", () => {
    const shim = read("lib/capacitor/ios-speech-recognition.ts");
    assert.match(shim, /export \{ isIosNativeRuntime \} from "\.\/ios-runtime";/);
    assert.doesNotMatch(shim, /registerPlugin|IosSpeechRecognition|checkVoicePermissions/);
  });
});

describe("Phase 8B: Android TinyASR simulation panel", () => {
  const SIMULATION = "lib/capacitor/tinyasr-simulation.ts";

  it("has no network or media APIs in tinyasr-simulation.ts", () => {
    const source = read(SIMULATION);
    assert.doesNotMatch(
      source,
      /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeerConnection|navigator\.|mediaDevices|getUserMedia|MediaRecorder|AudioContext|AudioWorklet/,
    );
  });

  it("labels the panel as simulation-only and shows the disabled speaker card", () => {
    const panel = read(ANDROID_PANEL);
    assert.match(panel, /فقط شبیه‌سازی/);
    assert.match(panel, /تشخیص گوینده/);
    assert.match(panel, /<p>به‌زودی<\/p>/);
    assert.match(panel, /aria-disabled="true"/);
  });

  it("lazy-loads the Voice AI tab client-only and only on native Android", () => {
    const workspace = read("features/dashboard/components/layout/WorkspaceSection.tsx");
    assert.match(
      workspace,
      /import\("@\/features\/settings\/public\/VoiceCommandsAndroidSection"\)/,
    );
    assert.match(workspace, /clientOnly: true/);
    assert.match(
      workspace,
      /case "voice":\s*return isAndroidNative \? <VoiceCommandsTab \/> : null;/,
    );
  });

  it("renders the simulation panel only from the Voice AI tab, never from the Android tab", () => {
    const section = read("features/settings/components/android-section/AndroidPlatformSection.tsx");
    assert.doesNotMatch(section, /TinyAsrSimulationPanel|VoiceCommandsAndroidSection/);
    assert.match(section, /دستورات صوتی/);
  });
});
