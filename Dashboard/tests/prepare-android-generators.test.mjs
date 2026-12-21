import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareAudioFoundation } from "../scripts/native/audio-foundation.mjs";
import { prepareNativePermissionsPlugin } from "../scripts/native/android-runtime-permissions.mjs";
import {
  prepareDailyIconAlarmReceiver,
  prepareDailyIconShortcutsPlugin,
} from "../scripts/native/daily-icon-shortcuts.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";
import { prepareSherpaAsrEngine } from "../scripts/native/sherpa-asr-engine.mjs";
import { prepareSileroAsset, prepareSileroVadGate } from "../scripts/native/silero-vad-gate.mjs";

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
      "SileroVadGate.kt",
      "SherpaAsrEngine.kt",
      "AudioRecordOwner.java",
    ];
    const generators = [
      prepareNativePermissionsPlugin,
      prepareDailyIconShortcutsPlugin,
      prepareDailyIconAlarmReceiver,
      prepareAlwaysOnVoiceService,
      prepareKotlinVoiceEngine,
      prepareSileroVadGate,
      prepareSherpaAsrEngine,
      prepareAudioFoundation,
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
      const gate = firstPass[7];
      const plugin = firstPass[0];
      const asr = firstPass[8];
      for (const method of [
        "getSherpaModelsState",
        "pickSherpaModel",
        "pickSherpaModelFolder",
        "setActiveSherpaModel",
        "deleteSherpaModel",
        "setSpeechEngine",
      ]) {
        assert.ok(plugin.includes(`@PluginMethod public void ${method}(PluginCall call)`));
      }
      assert.match(
        plugin,
        /new SherpaModelStore\(getContext\(\).getFilesDir\(\), speechModelPreferences\(\)\)/,
      );
      assert.match(plugin, /action.run\(store\);\s+reloadVoiceConfigIfRunning\(\)/);
      assert.match(
        plugin,
        /void reloadVoiceConfigIfRunning\(\)[^}]+isRunning\(\)[^}]+ACTION_RELOAD_CONFIG/,
      );
      assert.match(
        plugin,
        /stageModelFolder\(uri, staging\) : stageModelZip\(uri, staging\);\s+store.install\(staging,[^}]+}\s+finally \{\s+deleteRecursively\(staging\)/,
      );
      assert.match(asr, /File\(filesDir, "sherpa_models"\)/);
      assert.match(asr, /require\(engine != "sherpa" \|\| valid\(activeId\(\)\)\)/);
      assert.match(asr, /@JvmStatic fun detectModelKind\(dir: File\)/);
      assert.match(asr, /Layout\("nemo_transducer"[\s\S]+Layout\("nemo_ctc"/);
      assert.match(asr, /FeatureConfig\(sampleRate = 16000, featureDim = 80\)/);
      assert.match(asr, /val optimalThreads = Runtime\.getRuntime\(\)\.availableProcessors\(\)\.coerceIn\(2, 4\)/);
      assert.match(asr, /numThreads = optimalThreads,\s+provider = "cpu"/);
      assert.doesNotMatch(asr, /per_feature|normalizeType\s*=/);
      assert.match(asr, /finally \{\s+stream.release\(\)/);
      assert.doesNotMatch(service, /org\.vosk\.android\.SpeechService|OfflineRecognizer/);
      assert.ok(plugin.includes('result.put("hasActiveModel", hasActiveModel())'));
      assert.ok(plugin.includes("return getActiveSpeechModelDirectory() != null;"));
      assert.ok(
        plugin.includes(
          "return selectedSherpaDirectory() != null || hasActiveModel() || SpeechRecognizer.isRecognitionAvailable(getContext())",
        ),
      );
      assert.match(
        plugin,
        /startAlwaysOnVoice\(PluginCall call\)[^{]*\{[\s\S]*?if \(!hasActiveModel\(\)\)/,
      );
      assert.match(plugin, /if \(context == null \|\| modelDir == null\)/);
      assert.match(
        plugin,
        /if \(sherpaDir != null\)[^}]*new SherpaPushToTalk[^}]*return;\s+}\s+if \(activeModelDirectory != null\) \{\s+startVoskSpeechRecognition/,
      );
      const manual = plugin.slice(
        plugin.indexOf("class SherpaPushToTalk"),
        plugin.indexOf("private void startVoskSpeechRecognition"),
      );
      assert.match(manual, /record\.read\(frame, filled, frame\.length - filled\)/);
      assert.doesNotMatch(manual, /AudioRecord\.READ_NON_BLOCKING/);
      assert.match(
        manual,
        /finally \{\s+activeRecord = null;\s+AlwaysOnVoiceService\.closeRecorder\(record\)/,
      );
      assert.match(
        manual,
        /String text = engine\.transcribePcm16\(samples, 0, length, noiseFloorSq\);\s+if \(engine\.isAvailable\(\)\) return text;[\s\S]+SherpaSessions\.release\(engine\)[\s\S]+ensureVoskModelAndRecognizerLoaded/,
      );
      assert.match(
        manual,
        /if \(!current\(\)\) return;\s+manualSherpa = null;[\s\S]+event.put\("sessionId", client\)[\s\S]+notifyListeners\("speechRecognitionResult", event\)[\s\S]+resolvePendingSpeechStopCall\(text\)/,
      );
      assert.match(plugin, /pendingSpeechStopCall = call;\s+manual\.requestStop\(\)/);
      assert.match(
        dsp,
        /class ManualPcm[\s\S]+applyDcBlockInPlace\(frame[\s\S]+gain = preGain\(frame/,
      );
      assert.equal(service.match(/engines.reload\(\)/g)?.length, 2);
      assert.match(service, /void reload\(\)[\s\S]+useVosk\(\)/);
      assert.doesNotMatch(service, /SherpaAsrEngine|SherpaSessions|SherpaModelStore|selectedDirectory\(\)/);
      assert.match(service, /!label.isEmpty\(\) && engines.model != null/);
      assert.match(
        service,
        /boolean earlyUnkAbort = grammarEnabled && !hasRecognizedWordInUtterance/,
      );
      assert.match(service, /probe && engines.recognizer != null && !decoder.waitingForWake/);
      for (const method of ["getSileroVadState", "pickSileroVadModel", "deleteSileroVadModel"]) {
        assert.ok(plugin.includes(`@PluginMethod public void ${method}(PluginCall call)`));
      }
      assert.match(
        plugin,
        /pickSileroVadModel\(PluginCall call\)[^}]*ACTION_OPEN_DOCUMENT[^}]*CATEGORY_OPENABLE[^}]*"sileroVadFilePicked"/,
      );
      assert.match(
        plugin,
        /sileroVadFilePicked\(PluginCall call,[\s\S]*?"cancelled", true[\s\S]*?speechModelExecutor.execute[\s\S]*?SileroVadGate.installModel[\s\S]*?AlwaysOnVoiceService.requestConfigReload\(\)/,
      );
      assert.ok(
        plugin.includes(
          "فایل انتخاب‌شده معتبر نیست؛ فایل silero_vad.onnx نسخهٔ v6.3 یا v5.1.2 را انتخاب کنید.",
        ),
      );
      assert.match(
        plugin,
        /SileroVadGate.deleteModel\(getContext\(\)\);\s+AlwaysOnVoiceService.requestConfigReload\(\);\s+call.resolve\(sileroState\(\)\)/,
      );
      assert.match(
        service,
        /requestConfigReload\(\) \{\s+if \(isRunning\(\)\) configReloadRequested.set\(true\)/,
      );
      assert.match(
        gate,
        /if \(verified\(stream, output\) == null\) return false[\s\S]*?temp.renameTo\(File\(context.filesDir, MODEL\)\)[\s\S]*?finally \{\s+temp.delete/,
      );
      assert.doesNotMatch(service, /sherpa\.onnx/);
      assert.match(
        service,
        /configReloadRequested\.compareAndSet\(true, false\)[^}]*sileroVadGate\.close\(\);\s+sileroVadGate = new SileroVadGate\(this, sensitivity\)/,
      );
      assert.match(service, /boolean useSilero = sileroVadGate\.isAvailable\(\)/);
      assert.match(
        service,
        /if \(useSilero\) \{\s+sileroNeedsReset = true;\s+VoiceAudioDsp\.recordSileroFrameEvaluated\(\);\s+voiceActive = sileroVadGate\.acceptPcm16\(readChunk, offset, subLen\);\s+\} else \{[\s\S]+voiceActive = gainedPower >= \(dynamicThresholdSq \* 0\.45\) && speechLikeBand/,
      );
      assert.match(service, /gainedPower >= dynamicThresholdSq && speechLikeBand/);
      assert.match(
        service,
        /decoder\.reset\(engines\.recognizer\);\s+sileroVadGate\.reset\(\);\s+sileroNeedsReset = false;\s+inSpeech = false/,
      );
      assert.match(
        service,
        /finally \{[\s\S]*sileroVadGate\.close\(\);[\s\S]*decoder\.close\(\);[\s\S]*engines\.close/,
      );
      assert.ok(service.includes("new VoiceAudioDsp.PcmRingBuffer(3 * SAMPLE_RATE)"));
      assert.ok(service.includes("VoiceAudioDsp.buildWakeGrammarJson(label, wakeAliasesJson)"));
      assert.ok(service.includes("waitingForWake = wakeRecognizer != null && !armedAtOnset"));
      assert.ok(service.includes("ringBuffer.drainInto(replayFrame)"));
      const decoder = service.slice(
        service.indexOf("private final class UtteranceDecoder"),
        service.indexOf("private boolean isPhoneCallActive"),
      );
      assert.match(decoder, /if \(!waitingForWake\) return feedCommand[^;]+;\s+ringBuffer.append/);
      assert.match(decoder, /boolean endpoint = wakeRecognizer\.acceptWaveForm\(samples, length\)/);
      assert.match(decoder, /String partialText = \(!endpoint && probe\)[\s\S]+wakeRecognizer\.getPartialResult\(\)/);
      assert.match(decoder, /stableWakeOnlyPartialHits >= 2/);
      assert.match(decoder, /partialMatch == 2 \|\| stableWakeOnly/);
      assert.match(decoder, /finalWakeOnly = match == 1/);
      assert.match(decoder, /if \(wake\) \{[\s\S]+return replay\(full, nowMs\);\s+\}/);
      assert.match(
        decoder,
        /wakeDetected\(wakeRecognizer.getFinalResult\(\)\)\) return;[\s\S]+if \(finalWakeOnly\)[\s\S]+return;\s+\}\s+replay\(full, nowMs\)/,
      );
      assert.doesNotMatch(
        decoder,
        /dispatchCandidates|commandResult\(wakeRecognizer/,
      );
      assert.match(decoder, /ringBuffer.clear\(\);[\s\S]+wakeRecognizer.close\(\)/);
      assert.ok(gate.includes("class SileroVadGate"));
      assert.ok(gate.includes('const val RECOMMENDED_VERSION = "v6.3"'));
      assert.ok(
        gate.includes(
          'Pin("v6.3", 2204103, "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31")',
        ),
      );
      assert.ok(
        gate.includes(
          'Pin("v5.1.2", 2327524, "2623a2953f6ff3d2c1e61740c6cdb7168133479b267dfef114a4a3cc5bdd788f")',
        ),
      );
      assert.ok(plugin.includes('state.put("version", info.getVersion())'));
      assert.ok(plugin.includes('state.put("sizeBytes", info.getSizeBytes())'));
      assert.ok(gate.includes('const val MODEL = "silero_vad.onnx"'));
      assert.ok(gate.includes('MessageDigest.getInstance("SHA-256")'));
      assert.ok(gate.includes("const val WINDOW = 512"));
      assert.ok(gate.includes("sampleRate = 16000, numThreads = 1"));
      assert.equal(gate.match(/FloatArray\(/g)?.length, 1);
      assert.match(
        gate,
        /fun acceptPcm16\(samples: ShortArray, offset: Int, length: Int\): Boolean/,
      );
      assert.match(gate, /vad.acceptWaveform\(frame\)[\s\S]*vad.isSpeechDetected\(\)/);
      assert.match(gate, /detector = null[\s\S]*vad.release\(\)/);
      assert.match(dsp, /power < 8\.0 \* 8\.0/);
      assert.ok(dsp.includes("(targetRms / kotlin.math.sqrt(power)).coerceIn(1.0, maxGain)"));
      assert.ok(dsp.includes("kotlin.math.abs(x) - 24576.0"));
      assert.ok(
        firstPass[9].includes(
          "manager.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED)",
        ),
      );
      assert.ok(
        firstPass[9].includes(
          "int[] sources = {MediaRecorder.AudioSource.UNPROCESSED, MediaRecorder.AudioSource.VOICE_RECOGNITION,",
        ),
      );
      for (const effect of ["NoiseSuppressor", "AutomaticGainControl"]) {
        assert.ok(service.includes(`${effect}.isAvailable()`));
        assert.ok(service.includes(`${effect}.create(sessionId)`));
      }
      assert.match(service, /speakerPlaying\(audioManager\);\s+aec.setEnabled\(speakerActive\)/);
      const frame = service.slice(service.indexOf("double rawPower = metrics[0];"));
      assert.match(frame, /preRollBand\[preRollIndex\] = speechLikeBand;[\s\S]+boolean acousticallyAwake/);
      assert.match(frame, /VoiceAudioDsp\.preGain\(\s+vadFrame, 0, subLen, rawPower/);
      assert.match(
        frame,
        /VoiceAudioDsp\.preGain\(\s+preRoll\[slot\][^;]+;\s+decoder\.recordVerificationAudio\(preRoll\[slot\][^;]+;\s+endpointDispatchedInUtterance \|= decoder\.accept\(\s+engines\.recognizer, preRoll\[slot\]/,
      );
      assert.ok(frame.includes("noiseFloorSq * 0.96 + rawPower * 0.04"));
      assert.match(service, /SILERO_WARM_HOLD_MS = 450L/);
      assert.match(service, /floorMultiplier = "quiet"\.equals\(sensitivity\) \? 1\.45/);
      assert.ok(
        dsp.includes("val boundary = gluedWakeEnd(cleanTranscript, cleanWake, wakeCompact)"),
      );
      assert.ok(
        dsp.includes("val remainder = extractAfterWakeWord(transcript, wakeLabel) ?: return 0"),
      );
      assert.match(
        service,
        /boolean armed = armedAtOnset \|\| nowMs < wakeArmedUntilMs;\s+wakeArmedUntilMs = 0L;/,
      );
      assert.match(
        service,
        /if \(remainder == null\) \{\s+if \(!armed\) continue;[\s\S]*?nativeCandidates.add\(cand\)/,
      );
      assert.match(
        service,
        /String remainder = VoiceAudioDsp\.extractAfterWakeWord\(cand, wakeLabel\);[\s\S]*?nativeCandidates\.add\(remainder\);[\s\S]*?dispatchCandidates\(\s*webCandidates,\s*wakeLabel,\s*true,\s*nativeCandidates,/,
      );
      assert.match(
        service,
        /ClosedVoiceDispatch\.dispatchScored\(\s*getApplicationContext\(\), nativeCandidates, nativeScores, wakeLabel, wakeAlreadyVerified\)/,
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
      assert.ok(closed.includes("import org.java_websocket.enums.ReadyState;"));
      assert.ok(closed.includes("boolean isConnecting() {"));
      assert.ok(closed.includes("return getReadyState() == ReadyState.NOT_YET_CONNECTED;"));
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
    check(dsp.buildWakeGrammarJson("هی خانه") == """["هی خانه","هی خونه","[unk]"]""")
    check(dsp.buildWakeGrammarJson(" سارا ") == """["سارا","[unk]"]""")
    check(dsp.buildWakeGrammarJson("") == """["[unk]"]""")
    val manual = VoiceAudioDsp.ManualPcm()
    val silence = ShortArray(512)
    repeat(28) { check(!manual.append(silence, 512)) }
    repeat(3) {
        val speech = ShortArray(512) { (300.0 * kotlin.math.sin(it * 0.4)).toInt().toShort() }
        check(!manual.append(speech, 512))
    }
    check(manual.samples.max() > 300)
    repeat(24) { check(!manual.append(silence, 512)) }
    check(manual.append(silence, 512))
    check(manual.length == 56 * 512)
    val timed = VoiceAudioDsp.ManualPcm()
    repeat(374) { check(!timed.append(ShortArray(512), 512)) }
    check(timed.append(ShortArray(512), 512) && timed.length == 12 * 16000)
    val ring = VoiceAudioDsp.PcmRingBuffer(80000)
    val pcm = ShortArray(83001) { it.toShort() }
    for (offset in pcm.indices step 512) {
        val chunk = pcm.copyOfRange(offset, minOf(offset + 512, pcm.size))
        ring.append(chunk, chunk.size)
    }
    val frame = ShortArray(512)
    var cursor = 3001
    while (true) {
        val count = ring.drainInto(frame)
        if (count == 0) break
        repeat(count) { check(frame[it] == pcm[cursor++]) }
    }
    check(cursor == pcm.size)
    ring.append(frame, 17)
    ring.clear()
    check(ring.drainInto(frame) == 0)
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

it("pins the official static Sherpa AAR without changing Vosk ABI coverage", async () => {
  const prepare = await readFile(
    new URL("../scripts/prepare-android.mjs", import.meta.url),
    "utf8",
  );
  assert.ok(
    prepare.includes("await prepareSileroVadGate(path.dirname(activityPath), packageName)"),
  );
  assert.ok(prepare.includes("await configureSherpaDependency()"));
  assert.ok(prepare.includes("https://github.com/k2-fsa/sherpa-onnx/releases/download"));
  assert.ok(prepare.includes('const module = "sherpa-onnx-static-link-onnxruntime"'));
  assert.ok(prepare.includes('const version = "1.12.34"'));
  assert.ok(prepare.includes("v[revision]/[artifact]-[revision].[ext]"));
  assert.ok(prepare.includes("implementation 'com.k2fsa.sherpa.onnx:${module}:${version}@aar'"));
  assert.ok(prepare.includes("pickFirsts += ['**/libc++_shared.so']"));
  assert.ok(prepare.includes("def homeControlSupportedAbis = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64']"));
  assert.ok(prepare.includes("abiFilters.addAll(homeControlSelectedAbis)"));
  assert.ok(prepare.includes("-keep class com.k2fsa.sherpa.onnx.*VadModelConfig"));
  assert.ok(
    prepare.includes("await prepareSherpaAsrEngine(path.dirname(activityPath), packageName)"),
  );
  for (const name of [
    "OfflineRecognizer",
    "OfflineRecognizerConfig",
    "OfflineRecognizerResult",
    "OfflineModelConfig",
    "OfflineTransducerModelConfig",
    "OfflineNemoEncDecCtcModelConfig",
    "FeatureConfig",
    "OfflineStream",
    "Offline*ModelConfig",
    "HomophoneReplacerConfig",
    "QnnConfig",
  ]) {
    assert.ok(prepare.includes(`-keep class com.k2fsa.sherpa.onnx.${name} { *; }`), name);
  }
});

// Optional local JVM harness. No network, native binaries or model are required for generator tests.
if (process.env.KOTLINC && process.env.JAVA_HOME && process.env.SILERO_VAD_MODEL) {
  it("runs the generated gate against a recording Vad double and a verified Silero model", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "silero-gate-jvm-"));
    try {
      await prepareSileroVadGate(dir, "voice.test");
      const files = {
        "Context.kt": `package android.content
import java.io.File
class Context(val filesDir: File, val assets: Assets)
class Assets(val dir: File) { fun open(name: String) = File(dir, name).inputStream() }`,
        "Sherpa.kt": `package com.k2fsa.sherpa.onnx
import android.content.Assets
class SileroVadModelConfig(val model: String, val windowSize: Int, val threshold: Float)
class VadModelConfig(val sampleRate: Int, val numThreads: Int, val provider: String, val sileroVadModelConfig: SileroVadModelConfig)
class Vad(val assetManager: Assets?, val config: VadModelConfig) {
    companion object { lateinit var last: Vad; var failLoad = false }
    init { if (failLoad) throw UnsatisfiedLinkError(); last = this }
    var calls = 0; var queued = false; var releases = 0; var failReset = false; var failRead = false
    var buffer: FloatArray? = null
    fun acceptWaveform(frame: FloatArray) {
        if (failRead) error("inference failed")
        check(!queued && (buffer == null || frame === buffer))
        buffer = frame; calls++; queued = true
    }
    fun isSpeechDetected() = buffer!![0] == -1f
    fun empty() = !queued
    fun pop() { queued = false }
    fun reset() { if (failReset) error("reset failed") }
    fun release() { releases++ }
}`,
        "GateTest.kt": `package voice.test
import android.content.*
import java.io.File
import com.k2fsa.sherpa.onnx.Vad
fun main(args: Array<String>) {
    val files = File("files").apply { mkdir() }
    val assets = File("assets").apply { mkdir() }
    val context = Context(files, Assets(assets))
    val model = File(files, "silero_vad.onnx")
    check(SileroVadGate.modelInfo(context).source == "none")
    check(!SileroVadGate(context).isAvailable())
    model.writeBytes(ByteArray(2327524))
    check(!SileroVadGate(context).isAvailable())
    val asset = File(args.first()).copyTo(File(assets, model.name))
    fun expectInfo(source: String, size: Long) {
        val info = SileroVadGate.modelInfo(context)
        check(info.source == source && info.sizeBytes == size)
        check(info.version == when (size) { 2204103L -> "v6.3"; 2327524L -> "v5.1.2"; else -> "" })
    }
    expectInfo("asset", asset.length())
    check(SileroVadGate.modelInfo(context).source == "asset")
    val valid = asset.readBytes()
    fun install(bytes: ByteArray) = bytes.inputStream().use { SileroVadGate.installModel(context, it) }
    for (path in args) {
        val bytes = File(path).readBytes()
        check(install(bytes))
        expectInfo("user", bytes.size.toLong())
        check(!install(bytes.apply { this[0] = (this[0].toInt() xor 1).toByte() }))
        expectInfo("user", bytes.size.toLong())
    }
    check(install(valid))
    expectInfo("user", asset.length())
    for (bad in listOf(valid.copyOf(128), valid + 0.toByte(), ByteArray(valid.size))) {
        check(!install(bad))
        check(model.readBytes().contentEquals(valid))
        check(files.list()!!.single() == model.name)
    }
    val interrupted = object : java.io.InputStream() {
        override fun read(): Int = throw java.io.IOException("provider error")
    }
    check(runCatching { SileroVadGate.installModel(context, interrupted) }.exceptionOrNull() is java.io.IOException)
    check(files.list()!!.single() == model.name && model.readBytes().contentEquals(valid))
    SileroVadGate.deleteModel(context)
    check(!model.exists())
    expectInfo("asset", asset.length())
    Vad.failLoad = true
    check(!SileroVadGate(context).isAvailable())
    Vad.failLoad = false
    val gate = SileroVadGate(context, "quiet")
    val vad = Vad.last
    check(gate.isAvailable() && vad.assetManager != null)
    check(vad.config.sileroVadModelConfig.threshold == 0.35f)
    check(install(valid))
    val pcm = ShortArray(1026)
    pcm[1] = Short.MIN_VALUE; pcm[512] = Short.MAX_VALUE
    check(!gate.acceptPcm16(pcm, -1, 512) && !gate.acceptPcm16(pcm, 1, Int.MAX_VALUE))
    check(!gate.acceptPcm16(pcm, 1, 300) && vad.calls == 0)
    check(gate.acceptPcm16(pcm, 301, 212) && vad.calls == 1)
    check(vad.buffer!![511] == 32767f / 32768f && !vad.queued)
    gate.acceptPcm16(pcm, 1, 511); gate.reset()
    check(!gate.acceptPcm16(pcm, 1, 1) && vad.calls == 1)
    gate.reset()
    check(gate.acceptPcm16(pcm, 1, 1024) && vad.calls == 3 && !vad.queued)
    vad.failRead = true
    check(!gate.acceptPcm16(pcm, 1, 512) && !gate.isAvailable())
    gate.close(); gate.close(); check(vad.releases == 1)
    for ((mode, threshold) in listOf("balanced" to 0.50f, "noisy" to 0.65f)) {
        val other = SileroVadGate(context, mode)
        check(other.isAvailable() && Vad.last.assetManager == null)
        check(Vad.last.config.sileroVadModelConfig.threshold == threshold)
        Vad.last.failReset = true; other.reset()
        check(!other.isAvailable() && Vad.last.releases == 1)
    }
    asset.delete()
    SileroVadGate.deleteModel(context)
    SileroVadGate.deleteModel(context)
    expectInfo("none", 0L)
    check(!SileroVadGate(context).isAvailable())
}`,
      };
      for (const [file, source] of Object.entries(files))
        await writeFile(path.join(dir, file), source);
      execFileSync(
        process.env.KOTLINC,
        ["SileroVadGate.kt", ...Object.keys(files), "-include-runtime", "-d", "gate.jar"],
        { cwd: dir },
      );
      execFileSync(
        path.join(process.env.JAVA_HOME, "bin", "java"),
        [
          "-jar",
          "gate.jar",
          path.resolve(process.env.SILERO_VAD_MODEL),
          ...(process.env.SILERO_VAD_LEGACY_MODEL
            ? [path.resolve(process.env.SILERO_VAD_LEGACY_MODEL)]
            : []),
        ],
        { cwd: dir },
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

it("rejects missing and wrong-hash Silero caches without blocking preparation", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "silero-assets-"));
  try {
    const bad = path.join(dir, "bad.onnx");

    const asset = path.join(dir, "silero_vad.onnx");
    for (const size of [2204103, 2327524]) {
      await writeFile(bad, Buffer.alloc(size));
      assert.equal(await prepareSileroAsset(dir, ["", bad]), false);
      await assert.rejects(readFile(asset), { code: "ENOENT" });
    }
    for (const fixture of [process.env.SILERO_VAD_LEGACY_MODEL, process.env.SILERO_VAD_MODEL]) {
      if (!fixture) continue;
      assert.equal(await prepareSileroAsset(dir, [bad, fixture]), true);
      assert.deepEqual(await readFile(asset), await readFile(fixture));
      assert.equal(await prepareSileroAsset(dir, []), true);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

if (process.env.KOTLINC && process.env.JAVA_HOME) {
  it("runs Sherpa layout, PCM, lifecycle, private installation and engine preference cases", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "sherpa-asr-jvm-"));
    try {
      await prepareSherpaAsrEngine(dir, "voice.test");
      const files = {
        "Prefs.kt": `package android.content
class SharedPreferences {
    val all = mutableMapOf<String, Any>()
    fun edit() = this
    fun putString(key: String, value: String) = apply { all[key] = value }
    fun remove(key: String) = apply { all.remove(key) }
    fun apply() {}
}`,
        "Sherpa.kt": `package com.k2fsa.sherpa.onnx
class FeatureConfig(val sampleRate: Int, val featureDim: Int)
class OfflineTransducerModelConfig(val encoder: String, val decoder: String, val joiner: String)
class OfflineNemoEncDecCtcModelConfig(val model: String)
class OfflineModelConfig(val tokens: String, val modelType: String, val numThreads: Int, val provider: String) {
    lateinit var transducer: OfflineTransducerModelConfig
    lateinit var nemo: OfflineNemoEncDecCtcModelConfig
}
class OfflineRecognizerConfig(val featConfig: FeatureConfig, val modelConfig: OfflineModelConfig)
class OfflineStream {
    val ptr = 1L
    var released = false
    fun acceptWaveform(samples: FloatArray, sampleRate: Int) {
        check(sampleRate == 16000 && samples.contentEquals(floatArrayOf(-1f, 0f, 32767f/32768f)))
    }
    fun release() { released = true }
}
class OfflineRecognizer(val config: OfflineRecognizerConfig) {
    companion object { lateinit var last: OfflineRecognizer; var invalid = false }
    private val ptr = if (invalid) 0L else 1L
    init { last = this }
    var releases = 0; var fail = false; var streams = 0
    lateinit var current: OfflineStream
    val text = "  چراغ روشن  "
    fun createStream() = OfflineStream().also { current = it; streams++ }
    fun decode(stream: OfflineStream) { check(!fail && stream === current) }
    fun getResult(stream: OfflineStream) = this
    fun release() { releases++ }
}`,
        "Test.kt": `package voice.test
import android.content.SharedPreferences
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import java.io.File
object VoiceAudioDsp { fun normalizePersianFast(text: String) = text.trim() }
fun main() {
    val prefs = SharedPreferences()
    val files = File("files")
    val store = SherpaModelStore(files, prefs)
    check(store.activeEngine() == "vosk")
    check(runCatching { store.setEngine("sherpa") }.isFailure)
    check(runCatching { store.setEngine("other") }.isFailure)
    val staging = store.staging()
    val model = File(staging, "Shenava").apply { mkdir() }
    fun add(name: String) = File(model, name).apply { writeText("x") }
    add("model.onnx")
    check(SherpaAsrEngine.detectModelKind(model) == null)
    add("tokens.txt"); add("model.int8.onnx")
    check(SherpaAsrEngine.detectModelKind(model) == "nemo_ctc")
    check(store.models().isEmpty())
    val engine = SherpaAsrEngine(model)
    val native = OfflineRecognizer.last
    val config = native.config.modelConfig
    check(engine.isAvailable() && config.nemo.model.endsWith("model.int8.onnx"))
    check(config.modelType == "nemo_ctc" && config.numThreads == 2 && config.provider == "cpu")
    check(native.config.featConfig.let { it.sampleRate == 16000 && it.featureDim == 80 })
    val pcm = shortArrayOf(5, Short.MIN_VALUE, 0, Short.MAX_VALUE, 6)
    check(engine.transcribePcm16(pcm, -1, 2).isEmpty())
    check(engine.transcribePcm16(pcm, 1, Int.MAX_VALUE).isEmpty() && native.streams == 0)
    check(engine.transcribePcm16(pcm, 1, 3) == "چراغ روشن" && native.current.released)
    native.fail = true
    check(engine.transcribePcm16(pcm, 1, 3).isEmpty() && native.current.released)
    engine.close(); engine.close(); check(!engine.isAvailable() && native.releases == 1)
    store.install(staging, "test.zip", true, hasActiveVosk = false)
    check(store.activeEngine() == "sherpa")
    val ctc = store.models().single()
    check(ctc.name == "Shenava" && ctc.active && ctc.sizeBytes == 3L)
    store.setEngine("sherpa")
    check(SherpaModelStore(files, prefs).activeEngine() == "sherpa")
    val selected = checkNotNull(store.selectedDirectory())
    check(selected.name == ctc.id && !File(files, "speech-models").exists())
    val worker = checkNotNull(SherpaSessions.acquire(selected))
    val manual = checkNotNull(SherpaSessions.acquire(selected))
    check(worker === manual)
    SherpaSessions.release(manual)
    check(worker.isAvailable())
    store.setEngine("vosk")
    check(store.selectedDirectory() == null)
    SherpaSessions.release(worker)
    check(!worker.isAvailable() && OfflineRecognizer.last.releases == 1)
    store.setEngine("sherpa")
    val reloaded = checkNotNull(SherpaSessions.acquire(selected))
    check(reloaded !== worker)
    OfflineRecognizer.last.fail = true
    check(reloaded.transcribePcm16(pcm, 1, 3).isEmpty() && !reloaded.isAvailable())
    SherpaSessions.release(reloaded)
    OfflineRecognizer.invalid = true
    check(SherpaSessions.acquire(selected) == null)
    OfflineRecognizer.invalid = false
    val rnnt = store.staging()
    for (name in listOf("tokens.txt", "encoder.int8.onnx", "decoder.onnx")) File(rnnt, name).writeText("x")
    check(runCatching { store.install(rnnt, "bad", true, hasActiveVosk = false) }.isFailure)
    check(store.models().single().id == ctc.id)
    File(rnnt, "joiner-v1.onnx").writeText("x")
    check(SherpaAsrEngine.detectModelKind(rnnt) == "nemo_transducer")
    SherpaAsrEngine(rnnt).use {
        val other = OfflineRecognizer.last.config.modelConfig
        check(it.isAvailable() && other.modelType == "nemo_transducer")
        check(other.transducer.joiner.endsWith("joiner-v1.onnx"))
    }
    OfflineRecognizer.invalid = true
    check(!SherpaAsrEngine(rnnt).isAvailable() && OfflineRecognizer.last.releases == 1)
    store.setEngine("vosk")
    store.install(rnnt, "RNNT.zip", false, hasActiveVosk = false)
    check(store.activeEngine() == "vosk" && store.models().single { it.active }.id == ctc.id)
    val second = store.models().single { !it.active }
    check(second.name == "RNNT")
    check(runCatching { store.activate("../", false) }.isFailure)
    check(runCatching { store.delete("../") }.isFailure)
    store.activate(second.id, hasActiveVosk = true)
    check(store.activeEngine() == "vosk")
    store.activate(ctc.id, hasActiveVosk = false)
    check(store.activeEngine() == "sherpa")
    store.activate(second.id, hasActiveVosk = true)
    store.delete(ctc.id)
    check(store.selectedDirectory()?.name == second.id)
    check(store.activeEngine() == "sherpa" && store.models().single().active)
    store.delete(second.id)
    check(store.models().isEmpty() && store.activeEngine() == "vosk" && store.selectedDirectory() == null)
    prefs.all["speech_engine"] = "sherpa"; prefs.all["active_sherpa_model_id"] = 42
    check(store.activeEngine() == "vosk")
}`,
      };
      for (const [file, source] of Object.entries(files))
        await writeFile(path.join(dir, file), source);
      execFileSync(
        process.env.KOTLINC,
        ["SherpaAsrEngine.kt", ...Object.keys(files), "-include-runtime", "-d", "asr.jar"],
        { cwd: dir },
      );
      execFileSync(path.join(process.env.JAVA_HOME, "bin", "java"), ["-jar", "asr.jar"], {
        cwd: dir,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}
