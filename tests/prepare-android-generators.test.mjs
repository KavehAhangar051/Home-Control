import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareNativePermissionsPlugin } from "../scripts/native/android-runtime-permissions.mjs";
import {
  prepareDailyIconAlarmReceiver,
  prepareDailyIconShortcutsPlugin,
} from "../scripts/native/daily-icon-shortcuts.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";

describe("Android native source generators", () => {
  it("generates package-scoped Java and Kotlin sources consistently across repeated runs", async () => {
    const sourceDirectory = await mkdtemp(path.join(tmpdir(), "home-control-android-"));
    const packageName = "com.example.homecontrol";
    const generatedFiles = [
      "AndroidRuntimePermissionsPlugin.java",
      "PersonalizedIconShortcutsPlugin.java",
      "DailyIconAlarmReceiver.java",
      "AlwaysOnVoiceService.java",
      "VoiceAudioDsp.kt",
      "KotlinVoicePlugin.kt",
      "ClosedVoiceDispatch.java",
    ];
    const generators = [
      prepareNativePermissionsPlugin,
      prepareDailyIconShortcutsPlugin,
      prepareDailyIconAlarmReceiver,
      prepareAlwaysOnVoiceService,
      prepareKotlinVoiceEngine,
    ];

    try {
      for (const generate of generators) {
        await generate(sourceDirectory, packageName);
      }

      const firstPass = await Promise.all(
        generatedFiles.map((fileName) => readFile(path.join(sourceDirectory, fileName), "utf8")),
      );

      for (let index = 0; index < firstPass.length; index++) {
        const expectedPrefix = generatedFiles[index].endsWith(".kt")
          ? `package ${packageName}`
          : `package ${packageName};`;
        assert.ok(firstPass[index].startsWith(expectedPrefix));
      }

      assert.match(firstPass[0], /public class AndroidRuntimePermissionsPlugin/);
      assert.match(firstPass[0], /VoiceAudioDsp\.computeGrammarSignature/);
      assert.match(firstPass[0], /getPersistedWarmupGrammarJson/);
      assert.match(firstPass[1], /public class PersonalizedIconShortcutsPlugin/);
      assert.match(firstPass[2], /public class DailyIconAlarmReceiver/);
      assert.match(firstPass[3], /public class AlwaysOnVoiceService/);
      assert.match(firstPass[3], /VoiceAudioDsp\.applyDcBlockInPlace/);
      assert.match(firstPass[4], /object VoiceAudioDsp/);
      assert.match(firstPass[4], /fun applyDcBlockInPlace/);
      assert.match(firstPass[5], /@CapacitorPlugin\(name = "KotlinVoice"\)/);
      assert.match(firstPass[5], /class KotlinVoicePlugin/);
      assert.match(firstPass[5], /fun prewarmGrammar/);
      assert.match(firstPass[5], /fun getTelemetry/);

      for (const generate of generators) {
        await generate(sourceDirectory, packageName);
      }

      const secondPass = await Promise.all(
        generatedFiles.map((fileName) => readFile(path.join(sourceDirectory, fileName), "utf8")),
      );
      assert.deepEqual(secondPass, firstPass);
    } finally {
      await rm(sourceDirectory, { recursive: true, force: true });
    }
  });
});
