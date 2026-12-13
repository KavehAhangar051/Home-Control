import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
      assert.ok(
        dsp.includes("val boundary = gluedWakeEnd(cleanTranscript, cleanWake, wakeCompact)"),
      );
      assert.ok(
        dsp.includes("val remainder = extractAfterWakeWord(transcript, wakeLabel) ?: return 0"),
      );
      assert.match(service, /boolean armed = nowMs < wakeArmedUntilMs;\s+wakeArmedUntilMs = 0L;/);
      assert.match(
        service,
        /if \(remainder == null\) \{\s+if \(!armed\) continue;[\s\S]*?nativeCandidates.add\(cand\)/,
      );
      assert.match(
        service,
        /String remainder = VoiceAudioDsp.extractAfterWakeWord\(cand, wakeLabel\);[\s\S]*?nativeCandidates.add\(remainder\);[\s\S]*?dispatchCandidates\(webCandidates, wakeLabel, true, nativeCandidates\)/,
      );
      assert.ok(
        service.includes(
          "ClosedVoiceDispatch.dispatch(getApplicationContext(), nativeCandidates, wakeLabel, wakeAlreadyVerified)",
        ),
      );
      assert.ok(
        closed.includes(
          "wakeAlreadyVerified ? text : VoiceAudioDsp.extractAfterWakeWord(text, wakeLabel)",
        ),
      );
      assert.match(
        closed,
        /String phrase = VoiceAudioDsp.normalizePersianFast\(command\);\s+String payload = plan.commands.get\(phrase\);/,
      );
      assert.doesNotMatch(closed, /phrase.startsWith\(wake/);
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

// Exercise the actual generated Kotlin on hosts with a JVM toolchain, without an Android SDK.
if (process.env.KOTLINC && process.env.JAVA_HOME) {
  it("runs glued, custom, fuzzy and wake-only cases against generated VoiceAudioDsp", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "voice-wake-jvm-"));
    try {
      await prepareKotlinVoiceEngine(dir, "voice.test");
      const files = {
        "Context.kt": `package android.content
class Context {
    companion object { const val MODE_PRIVATE = 0 }
    fun getSharedPreferences(key: String, mode: Int) = this
    fun getString(key: String, fallback: String) = fallback
}`,
        "Effects.kt": `package android.media.audiofx
object NoiseSuppressor { fun isAvailable() = false }
object AcousticEchoCanceler { fun isAvailable() = false }`,
        "Json.kt": `package org.json
class JSONArray { fun length() = 0; fun optString(i: Int, fallback: String) = fallback }`,
        "WakeTest.kt": `package voice.test
object AlwaysOnVoiceService { const val SPEECH_MODEL_PREFS = "test" }
fun main() {
    val dsp = VoiceAudioDsp
    fun expect(text: String, wake: String, command: String?) {
        check(dsp.extractAfterWakeWord(text, wake) == command) { text }
        check(dsp.evaluateWakeWordMatch(text, wake) == when(command) { null -> 0; "" -> 1; else -> 2 })
    }
    expect("هی خانهآباژور روشن", "هی خانه", "آباژور روشن")
    expect("هیخانهچراغ", "هی خانه", "چراغ")
    expect("سارالامپ روشن", "سارا", "لامپ روشن")
    expect("ثارالامپ روشن", "سارا", "لامپ روشن")
    expect("دستیارچراغ روشن", "دستیار", "چراغ روشن")
    expect("ای خانه چراغ روشن", "هی خانه", "چراغ روشن")
    expect("هی خونه چراغ روشن", "هی خانه", "چراغ روشن")
    expect("هی خانه و چراغ روشن", "هی خانه", "چراغ روشن")
    expect("سارای چراغ روشن", "سارا", "چراغ روشن")
    expect("هی خانه", "هی خانه", "")
    expect("هیچیز روشن", "هی", null)
    expect("ساراب روشن", "سارا", null)
    expect("چراغ روشن", "هی خانه", null)
}`,
      };
      for (const [file, source] of Object.entries(files))
        await writeFile(path.join(dir, file), source);
      execFileSync(
        process.env.KOTLINC,
        ["VoiceAudioDsp.kt", ...Object.keys(files), "-include-runtime", "-d", "wake.jar"],
        { cwd: dir },
      );
      execFileSync(path.join(process.env.JAVA_HOME, "bin", "java"), ["-jar", "wake.jar"], {
        cwd: dir,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}
