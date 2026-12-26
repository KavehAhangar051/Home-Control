import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareNativePermissionsPlugin } from "../scripts/native/android-runtime-permissions.mjs";
import { prepareAudioFoundation } from "../scripts/native/audio-foundation.mjs";

const ROOT = process.cwd();
const PACKAGE = "com.example.legacyremoval";

const REMOVED_GENERATORS = [
  "scripts/native/always-on-voice-service.mjs",
  "scripts/native/kotlin-voice-engine.mjs",
  "scripts/native/closed-voice-dispatch.mjs",
  "scripts/native/speaker-verification.mjs",
  "scripts/native/sherpa-asr-engine.mjs",
  "scripts/native/silero-vad-gate.mjs",
];

// Phase 8B removed the Web/iOS voice UIs. ios-speech-recognition.ts stays only as a re-export shim.
const REMOVED_WEB_IOS_VOICE_FILES = [
  "features/settings/components/voice-commands-section/SpeechModelManager.tsx",
  "features/settings/components/voice-commands-section/AlwaysOnVoiceCard.tsx",
  "lib/audio/voiceAudioWorklet.ts",
  "components/MasterHeader/VoiceCommandButton/useVoiceCommandHandler.ts",
  "components/MasterHeader/VoiceCommandButton/index.tsx",
];

function read(relPath) {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Phase 8A: legacy Android voice stack removal contract", () => {
  it("deletes the legacy voice generators", () => {
    for (const relPath of REMOVED_GENERATORS) {
      assert.equal(existsSync(path.join(ROOT, relPath)), false, `${relPath} must be removed`);
    }
  });

  it("removes the Web/iOS voice UIs in Phase 8B", () => {
    for (const relPath of REMOVED_WEB_IOS_VOICE_FILES) {
      assert.equal(existsSync(path.join(ROOT, relPath)), false, `${relPath} must be removed`);
    }
  });

  it("removes Vosk, JNA, Sherpa and Java-WebSocket from the Gradle and R8 configuration", () => {
    const prepare = read("scripts/prepare-android.mjs");
    for (const token of [
      "vosk-android",
      "net.java.dev.jna",
      "sherpa-onnx",
      "Java-WebSocket",
      "com.k2fsa",
      "org.vosk",
      "AlwaysOnVoiceService",
      "prepareSileroAsset",
    ]) {
      assert.equal(prepare.includes(token), false, `prepare-android.mjs must not contain ${token}`);
    }
  });

  it("keeps DailyIconAlarmReceiver, BOOT_COMPLETED and the WebKit dependency", () => {
    const prepare = read("scripts/prepare-android.mjs");
    assert.match(prepare, /DailyIconAlarmReceiver/);
    assert.match(prepare, /android\.intent\.action\.BOOT_COMPLETED/);
    assert.match(prepare, /androidx\.webkit:webkit/);
  });

  it("generates exactly one AudioRecord constructor, owned by AudioRecordOwner", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "legacy-removal-"));

    try {
      await prepareAudioFoundation(dir, PACKAGE);
      await prepareNativePermissionsPlugin(dir, PACKAGE);

      let total = 0;
      for (const name of await readdir(dir)) {
        if (!name.endsWith(".java")) continue;
        const source = await readFile(path.join(dir, name), "utf8");
        const count = source.match(/new AudioRecord\(/g)?.length ?? 0;
        total += count;
        if (count > 0) assert.equal(name, "AudioRecordOwner.java", `${name} creates AudioRecord`);
      }

      assert.equal(total, 1, "exactly one AudioRecord constructor in generated sources");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not generate the legacy createRecord factory or the always-on service guard", async () => {
    const audio = read("scripts/native/audio-foundation.mjs");
    const models = read("scripts/native/tinyasr-model-manager.mjs");
    assert.doesNotMatch(audio, /createRecord\(/);
    assert.doesNotMatch(models, /AlwaysOnVoiceService/);
    assert.doesNotMatch(models, /always_on_service_running/);
  });

  it("keeps the TinyASR simulation stop and hash cache intact", () => {
    const models = read("scripts/native/tinyasr-model-manager.mjs");
    assert.match(models, /public void stopSimulation\(\)/);
    assert.match(models, /hashCache/);
  });

  it("keeps the legacy TypeScript voice paths removed without native calls", () => {
    for (const relPath of [
      "lib/capacitor/speaker-verification.ts",
      "lib/capacitor/kotlin-voice.ts",
    ]) {
      assert.equal(existsSync(path.join(ROOT, relPath)), false, `${relPath} must be removed`);
    }
    const perms = read("lib/capacitor/android-permissions.ts");
    assert.doesNotMatch(
      perms,
      /AndroidRuntimePermissions\.(startSpeechRecognition|startAlwaysOnVoice|getSpeechModels)/,
    );
    assert.doesNotMatch(perms, /AlwaysOnVoice|AndroidSherpa|AndroidSpeechModel/);
  });
});
