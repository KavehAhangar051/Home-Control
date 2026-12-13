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
    ];
    const generators = [
      prepareNativePermissionsPlugin,
      prepareDailyIconShortcutsPlugin,
      prepareDailyIconAlarmReceiver,
      prepareAlwaysOnVoiceService,
      prepareKotlinVoiceEngine,
      prepareSileroVadGate,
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
          "فایل انتخاب‌شده معتبر نیست؛ لطفاً فایل silero_vad.onnx نسخه v5.1.2 (۲٫۲ مگابایت) را انتخاب کنید.",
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
        /if \(!verified\(stream, output\)\) return false[\s\S]*?temp.renameTo\(File\(context.filesDir, MODEL\)\)[\s\S]*?finally \{\s+temp.delete/,
      );
      assert.doesNotMatch(service, /sherpa\.onnx/);
      assert.match(
        service,
        /configReloadRequested\.compareAndSet\(true, false\)[^}]*sileroVadGate\.close\(\);\s+sileroVadGate = new SileroVadGate\(this, sensitivity\)/,
      );
      assert.match(
        service,
        /sileroVadGate\.acceptPcm16\(readChunk, offset, subLen\);\s+\/\/[^\n]+\s+boolean useSilero = sileroVadGate\.isAvailable/,
      );
      assert.equal(service.match(/useSilero \? neuralSpeech && aboveFloor/g)?.length, 2);
      assert.ok(service.includes("meanSq >= dynamicThresholdSq && speechLikeBand"));
      assert.ok(service.includes("meanSq >= (dynamicThresholdSq * 0.52) && speechLikeBand"));
      assert.match(
        service,
        /decoder\.reset\(recognizer\);\s+sileroVadGate\.reset\(\);\s+inSpeech = false/,
      );
      assert.match(
        service,
        /finally \{[\s\S]*sileroVadGate\.close\(\);[\s\S]*decoder\.close\(\);[\s\S]*releaseSharedModel/,
      );
      assert.ok(service.includes("new VoiceAudioDsp.PcmRingBuffer(5 * SAMPLE_RATE)"));
      assert.ok(service.includes("VoiceAudioDsp.buildWakeGrammarJson(label)"));
      assert.ok(service.includes("waitingForWake = wakeRecognizer != null && !armedAtOnset"));
      assert.ok(service.includes("ringBuffer.drainInto(replayFrame)"));
      const decoder = service.slice(
        service.indexOf("private final class UtteranceDecoder"),
        service.indexOf("private boolean isPhoneCallActive"),
      );
      assert.match(decoder, /if \(!waitingForWake\) return feedCommand[^;]+;\s+ringBuffer.append/);
      assert.match(
        decoder,
        /endpoint \? wakeDetected\(wakeRecognizer.getResult\(\)\)[\s\S]+wakeRecognizer.getPartialResult\(\)[\s\S]+return wake && replay/,
      );
      assert.match(
        decoder,
        /wakeDetected\(wakeRecognizer.getFinalResult\(\)\)\) return;\s+replay\(full, nowMs\)/,
      );
      assert.doesNotMatch(
        decoder,
        /dispatchCandidates|ClosedVoiceDispatch|commandResult\(wakeRecognizer/,
      );
      assert.match(decoder, /ringBuffer.clear\(\);[\s\S]+wakeRecognizer.close\(\)/);
      assert.ok(gate.includes("class SileroVadGate"));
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
        /VoiceAudioDsp.preGain\(preRoll\[slot\][^;]+;\s+endpointDispatchedInUtterance \|= decoder.accept\(\s+recognizer, preRoll\[slot\]/,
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
    check(dsp.buildWakeGrammarJson("هی خانه") == """["هی خانه","هی خونه","[unk]"]""")
    check(dsp.buildWakeGrammarJson(" سارا ") == """["سارا","[unk]"]""")
    check(dsp.buildWakeGrammarJson("") == """["[unk]"]""")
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
  assert.ok(prepare.includes("include 'armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'"));
  assert.ok(prepare.includes("-keep class com.k2fsa.sherpa.onnx.*VadModelConfig"));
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
    check(SileroVadGate.modelSource(context) == "none")
    check(!SileroVadGate(context).isAvailable())
    model.writeBytes(ByteArray(2327524))
    check(!SileroVadGate(context).isAvailable())
    val asset = File(args.single()).copyTo(File(assets, model.name))
    check(SileroVadGate.modelSource(context) == "asset")
    val valid = asset.readBytes()
    fun install(bytes: ByteArray) = bytes.inputStream().use { SileroVadGate.installModel(context, it) }
    check(install(valid))
    check(SileroVadGate.modelSource(context) == "user")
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
    check(!model.exists() && SileroVadGate.modelSource(context) == "asset")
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
    check(SileroVadGate.modelSource(context) == "none")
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
        ["-jar", "gate.jar", path.resolve(process.env.SILERO_VAD_MODEL)],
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
    await writeFile(bad, Buffer.alloc(2327524));
    const asset = path.join(dir, "silero_vad.onnx");
    assert.equal(await prepareSileroAsset(dir, ["", bad]), false);
    await assert.rejects(readFile(asset), { code: "ENOENT" });
    if (process.env.SILERO_VAD_MODEL) {
      assert.equal(await prepareSileroAsset(dir, [bad, process.env.SILERO_VAD_MODEL]), true);
      assert.deepEqual(await readFile(asset), await readFile(process.env.SILERO_VAD_MODEL));
      assert.equal(await prepareSileroAsset(dir, []), true);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
