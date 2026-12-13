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
      const service = firstPass[3];
      const dsp = firstPass[4];
      const closed = firstPass[6];
      assert.match(dsp, /power < 40\.0 \* 40\.0/);
      assert.ok(dsp.includes("(2600.0 / sqrt(power)).coerceIn(1.0, 6.0)"));
      assert.ok(dsp.includes("kotlin.math.abs(x) - 24000.0"));
      assert.ok(
        service.includes("audioRecord.getAudioSource() == MediaRecorder.AudioSource.UNPROCESSED"),
      );
      for (const effect of ["NoiseSuppressor", "AutomaticGainControl"]) {
        assert.ok(service.includes(`if (!unprocessed && ${effect}.isAvailable())`));
      }
      assert.match(service, /speakerPlaying\(audioManager\);\s+aec.setEnabled\(speakerActive\)/);
      const frame = service.slice(service.indexOf("double rawPower = meanSq;"));
      assert.match(
        frame,
        /preRollBand\[preRollIndex\] = speechLikeBand;[^{}]+}\s+gain = VoiceAudioDsp.preGain\(readChunk/,
      );
      assert.match(
        frame,
        /VoiceAudioDsp.preGain\(preRoll\[slot\][^;]+;\s+if \(recognizer.acceptWaveForm\(preRoll\[slot\]/,
      );
      assert.ok(frame.includes("noiseFloorSq * 0.96 + rawPower * 0.04"));
      assert.equal(service.match(/\? 105\.0 :/g)?.length, 2);
      assert.equal(service.match(/\? 1\.75 :/g)?.length, 2);
      assert.match(
        service,
        /nowMs < wakeArmedUntilMs\) \{\s+wakeArmedUntilMs = 0L;[\s\S]*?nativeCandidates.add\(cand\);[\s\S]*?dispatchCandidates\(armed, wakeLabel, true, nativeCandidates\)/,
      );
      assert.ok(
        service.includes("dispatchCandidates(wakeWithCommand, wakeLabel, false, wakeWithCommand)"),
      );
      assert.ok(
        service.includes(
          "ClosedVoiceDispatch.dispatch(getApplicationContext(), nativeCandidates, wakeLabel, wakeAlreadyVerified)",
        ),
      );
      assert.match(
        closed,
        /phrase.startsWith\(wake \+ " "\)[^;]+;\s+} else if \(!wakeAlreadyVerified\) \{\s+continue;/,
      );
      assert.ok(
        service.includes(
          "settings.getBoolean(PREF_CONTINUE, false) && !settings.getBoolean(PREF_USER_STOP, false)",
        ),
      );
      assert.ok(service.includes("keepAlive ? START_STICKY : START_NOT_STICKY"));
      assert.ok(service.includes("intent == null ? (keepAlive ? ACTION_START : ACTION_STOP)"));
      assert.match(
        service,
        /ACTION_STOP.equals\(action\)[\s\S]*?stopSelf\(\);\s+return START_NOT_STICKY;/,
      );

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
