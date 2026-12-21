import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import {
  prepareAudioFoundation,
  prepareAudioFoundationUnitTests,
} from "../scripts/native/audio-foundation.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";
import { prepareNativePermissionsPlugin } from "../scripts/native/android-runtime-permissions.mjs";
import { prepareSpeakerVerification } from "../scripts/native/speaker-verification.mjs";
import { prepareSherpaAsrEngine } from "../scripts/native/sherpa-asr-engine.mjs";
import { prepareSileroVadGate } from "../scripts/native/silero-vad-gate.mjs";
import { prepareClosedVoiceDispatch } from "../scripts/native/closed-voice-dispatch.mjs";
import { prepareDailyIconAlarmReceiver } from "../scripts/native/daily-icon-shortcuts.mjs";

const PACKAGE = "com.example.audiofoundation";

const AUDIO_FILES = [
  "AudioFrame.java",
  "AudioFrameSource.java",
  "AudioRecordOwner.java",
  "RecordedAudioSource.java",
  "AudioFramePipeline.java",
  "PcmFormatConverter.java",
  "LinearMonoResampler.java",
  "AudioFramer.java",
  "PreRollRingBuffer.java",
  "LegacyPcm16SinkAdapter.java",
  "AudioFoundationTelemetry.java",
];

async function generateAll() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "audio-foundation-contract-"));

  const generators = [
    prepareAlwaysOnVoiceService,
    prepareAudioFoundation,
    prepareKotlinVoiceEngine,
    prepareNativePermissionsPlugin,
    prepareSpeakerVerification,
    prepareSherpaAsrEngine,
    prepareSileroVadGate,
    prepareClosedVoiceDispatch,
    prepareDailyIconAlarmReceiver,
  ];

  for (const generate of generators) {
    await generate(directory, PACKAGE);
  }

  const files = {};

  for (const name of await readdir(directory)) {
    if (name.endsWith(".java") || name.endsWith(".kt")) {
      files[name] = await readFile(path.join(directory, name), "utf8");
    }
  }

  return { directory, files };
}

function must(files, name) {
  assert.ok(files[name], `${name} must be generated`);

  return files[name];
}

// Extracts the body of a method by its signature text, up to the next line that is exactly "    }".
function methodBody(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `missing signature: ${signature}`);
  const end = source.indexOf("\n    }\n", start);
  assert.ok(end > start, `unterminated method: ${signature}`);

  return source.slice(start, end);
}

async function withGenerated(run) {
  const { directory, files } = await generateAll();

  try {
    return await run(files);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe("Milestone 1.5: Android native audio foundation contract", () => {
  it("review-1 unit-tests-mkdir: prepareAudioFoundationUnitTests creates a missing nested directory", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "audio-foundation-mkdir-"));

    try {
      const missing = path.join(root, "nested", "app", "src", "test", "java", "com", "example", "audiofoundation");
      await prepareAudioFoundationUnitTests(missing, PACKAGE);
      const source = await readFile(path.join(missing, "AudioFoundationTest.java"), "utf8");
      assert.match(source, /^package com\.example\.audiofoundation;/m);
      assert.match(source, /@Test/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("voice-one-microphone-owner: exactly one new AudioRecord( in all generated sources, owned by AudioRecordOwner", () =>
    withGenerated(async (files) => {
      let total = 0;

      for (const [name, source] of Object.entries(files)) {
        const count = source.match(/new AudioRecord\(/g)?.length ?? 0;
        total += count;

        if (count > 0) assert.equal(name, "AudioRecordOwner.java", `${name} creates AudioRecord`);
      }

      assert.equal(total, 1, "exactly one AudioRecord constructor call in the whole generated tree");
    }));

  it("review-2 float-contract: AudioFrame stores normalized float pcmFloat and the pipeline has no double round-trip", () =>
    withGenerated(async (files) => {
      const frame = must(files, "AudioFrame.java");
      assert.match(frame, /final float\[\] pcmFloat;/);
      assert.doesNotMatch(frame, /short\[\] pcm16/);
      const pipeline = must(files, "AudioFramePipeline.java");
      assert.doesNotMatch(pipeline, /floatToPcm16\(/, "pipeline must not convert back to short");
      assert.doesNotMatch(pipeline, /short\[\]\s+\w+\s*=\s*new short/, "pipeline must not allocate short output");
      const resampler = must(files, "LinearMonoResampler.java");
      assert.doesNotMatch(resampler, /short/, "resampler works on float only");
      const ring = must(files, "PreRollRingBuffer.java");
      assert.doesNotMatch(ring, /short\[\]/);
      const adapter = must(files, "LegacyPcm16SinkAdapter.java");
      assert.match(adapter, /floatToPcm16\(/, "float to PCM16 happens only at the legacy boundary");
      assert.match(adapter, /private final short\[\] outBuffer/, "legacy adapter reuses one buffer");
      assert.doesNotMatch(methodBody(adapter, "void writeTo(AudioFrame frame"), /new short\[/);
    }));

  it("review-3 owner-open: getMinBufferSize guard, permission before construction, single source of truth for read sizes", () =>
    withGenerated(async (files) => {
      const owner = must(files, "AudioRecordOwner.java");
      assert.match(owner, /AudioRecord\.getMinBufferSize\(/);
      assert.match(owner, /minBytes\s*<=\s*0/);
      assert.match(owner, /Math\.max\(bufferBytes, minBytes \* 2\)/);
      const openBody = methodBody(owner, "static AudioRecordOwner open(");
      assert.match(openBody, /hasRecordAudioPermission\(context\)/);
      assert.ok(
        openBody.indexOf("hasRecordAudioPermission(context)") < openBody.indexOf("buildAndStart("),
        "permission check precedes AudioRecord construction",
      );
      assert.match(owner, /READ_BLOCKING/);
      // minSdk is 24 (see VOICE_AI_PHASE0_AUDIT.md section 10), so the 3-arg read API needs no guard.
      assert.match(owner, /SDK_INT >= 24|minSdk|API 24/i, "owner documents its minimum API level");
      assert.match(owner, /AudioRecordOwner\.createRecord|static android\.media\.AudioRecord createRecord|static AudioRecord createRecord/);
    }));

  it("review-3 owner-drop-tracking: read errors feed discontinuity counters and close is safe against a blocked read", () =>
    withGenerated(async (files) => {
      const owner = must(files, "AudioRecordOwner.java");
      const next = methodBody(owner, "public boolean nextFrame(AudioFrame target)");
      assert.match(next, /markDiscontinuity\(/, "read failure marks a discontinuity");
      assert.match(next, /reading\.set\(true\)|reading\.set\(false\)/, "reader tracks blocking state");
      const close = methodBody(owner, "public void close()");
      assert.match(close, /closed = true/);
      assert.doesNotMatch(close, /record\.release\(\)/, "release happens on the reader path, not while read() may run");
    }));

  it("review-3 no-per-frame-alloc: AudioFramer.emit does not allocate AudioFrame; frames come from preallocated storage", () =>
    withGenerated(async (files) => {
      const framer = must(files, "AudioFramer.java");
      const emit = methodBody(framer, "private void emit(");
      assert.doesNotMatch(emit, /new AudioFrame\(/);
      assert.doesNotMatch(emit, /new float\[/);
      assert.match(emit, /emitFrame/);
      const pipeline = must(files, "AudioFramePipeline.java");
      assert.doesNotMatch(methodBody(pipeline, "private void enqueue("), /new AudioFrame\(/);
    }));

  it("review-4 flush-and-wav: framer and pipeline flush partial frames, replay flushes at EOF, WAV parser is explicit", () =>
    withGenerated(async (files) => {
      assert.match(must(files, "AudioFramer.java"), /void flush\(/);
      assert.match(must(files, "AudioFramePipeline.java"), /void flush\(/);
      const replay = must(files, "RecordedAudioSource.java");
      assert.match(replay, /pipeline\.flush\(\)/);
      assert.match(replay, /static RecordedAudioSource fromWavBytes\(byte\[\] wavBytes\)/);

      for (const token of ["RIFF", "WAVE", "fmt ", "data", "IllegalArgumentException"]) {
        assert.match(replay, new RegExp(token), `WAV parser handles ${token}`);
      }
    }));

  it("review-5 ring-read-only: copyFromAfterSequence does not mutate gap or overflow counters", () =>
    withGenerated(async (files) => {
      const ring = must(files, "PreRollRingBuffer.java");
      const copy = methodBody(ring, "synchronized int copyFromAfterSequence(");
      assert.doesNotMatch(copy, /gapCount\s*(\+\+|\+=)/, "reads must not change counters");
      assert.doesNotMatch(copy, /overflowCount\s*(\+\+|\+=)/);
      assert.match(copy, /ascending|oldest/i);
      assert.match(ring, /synchronized long overflowCount\(\)/);
      assert.match(ring, /int capacity\(\)/);
    }));

  it("review-6 service-wiring: AlwaysOnVoiceService reads through AudioRecordOwner, PreRoll ring and legacy adapter", () =>
    withGenerated(async (files) => {
      const service = must(files, "AlwaysOnVoiceService.java");
      assert.match(service, /AudioRecordOwner\.open\(this, audioManager, recordBufferBytes, stopRequested\)/);
      assert.match(service, /owner\.readPcm16\(readChunk, desiredReadSamples\)/);
      assert.doesNotMatch(service, /audioRecord\.read\(/, "legacy direct read removed from the loop");
      const owner = must(files, "AudioRecordOwner.java");
      assert.match(owner, /new PreRollRingBuffer\(|PreRollRingBuffer\.createDefault\(\)/);
      assert.match(owner, /ring\.add\(/);
      assert.match(owner, /adapter\.writeTo\(/);
      assert.match(owner, /LegacyPcm16SinkAdapter/);
    }));

  it("review-6 service-wiring: the always-on service keeps exactly one AudioRecord constructor reachable through the owner", () =>
    withGenerated(async (files) => {
      const service = must(files, "AlwaysOnVoiceService.java");
      assert.doesNotMatch(service, /new AudioRecord\(/);
      assert.match(must(files, "AudioRecordOwner.java"), /new AudioRecord\(/);
    }));

  it("review-7 focus-and-task-lifecycle: no AudioFocus duck, AudioRecordingCallback silence detection, API 31 restart guard, bounded wake lock", () =>
    withGenerated(async (files) => {
      const service = must(files, "AlwaysOnVoiceService.java");
      // Standby listening must never duck the user's media.
      assert.doesNotMatch(service, /AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK/);
      assert.doesNotMatch(service, /AudioFocusRequest/);
      assert.doesNotMatch(service, /requestAudioFocus\(/);
      assert.doesNotMatch(service, /OnAudioFocusChangeListener/);
      // Interruption is detected through the recording callback instead.
      assert.match(service, /AudioManager\.AudioRecordingCallback/);
      assert.match(service, /registerAudioRecordingCallback\(recordingCallback, mainHandler\)/);
      assert.match(service, /SDK_INT >= Build\.VERSION_CODES\.Q[\s\S]{0,400}isClientSilenced\(\)/, "isClientSilenced guarded by API 29");
      assert.match(service, /getClientAudioSessionId\(\)/);
      assert.match(service, /captureSessionId/);
      assert.match(service, /MODE_IN_CALL/);
      assert.match(service, /MODE_IN_COMMUNICATION/);
      const unregister = methodBody(service, "private void unregisterRecordingCallback()");
      assert.match(unregister, /try \{/);
      assert.match(unregister, /\} finally \{/);
      assert.match(unregister, /unregisterAudioRecordingCallback\(recordingCallback\)/);
      const stop = methodBody(service, "private void stopAlwaysOnInternal(");
      assert.match(stop, /unregisterRecordingCallback\(\)/, "callback is removed on stop");
      // API 31+ refuses a background microphone restart after a system restart (intent == null).
      const onStart = methodBody(service, "public int onStartCommand(");
      assert.match(onStart, /intent == null && Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.S/);
      assert.doesNotMatch(onStart, /SDK_INT >= 34/);
      const onTask = methodBody(service, "public void onTaskRemoved(");
      assert.match(onTask, /RECORD_AUDIO|hasRecordAudioPermission/, "task removal checks microphone permission");
      assert.match(service, /wakeLock\.acquire\(WAKE_LOCK_TIMEOUT_MS\)/);
      assert.match(service, /thread\.join\(900L\)/);
      assert.match(service, /finally \{[\s\S]*releaseWakeLock\(\);/, "wake lock released in finally");
    }));

  it("review-8 single-handler: AlwaysOnVoiceService declares mainHandler exactly once, as a static field", () =>
    withGenerated(async (files) => {
      const service = must(files, "AlwaysOnVoiceService.java");
      const declarations = service.match(/^\s*(?:private|public|protected)?\s*(?:static\s+)?(?:final\s+)?Handler\s+mainHandler\s*=/gm) ?? [];
      assert.equal(declarations.length, 1, "mainHandler must be declared exactly once");
      assert.match(declarations[0], /\bstatic\b/, "mainHandler must stay static (used from static context)");
      assert.doesNotMatch(service, /private final Handler mainHandler/);
    }));

  it("review-2b sample-rate: the Vosk path only receives 16 kHz frames, and the resampler flushes its final sample", () =>
    withGenerated(async (files) => {
      const owner = must(files, "AudioRecordOwner.java");
      assert.match(owner, /int captureSampleRateHz\(\)/);
      assert.match(owner, /int outputSampleRateHz\(\)\s*\{\s*return AudioFramePipeline\.OUTPUT_SAMPLE_RATE_HZ;/);
      const service = must(files, "AlwaysOnVoiceService.java");
      assert.match(service, /owner\.readPcm16\(readChunk, desiredReadSamples\)/);
      const resampler = must(files, "LinearMonoResampler.java");
      assert.match(resampler, /int flush\(float\[\] output, int offset\)/);
      const pipeline = must(files, "AudioFramePipeline.java");
      assert.match(methodBody(pipeline, "void flush()"), /resampler\.flush\(/, "pipeline flush drains the resampler tail");
    }));

  it("scope guard: no TinyASR, Lombalo, KWS, DPDFNet or new hardware writer in the foundation sources", () =>
    withGenerated(async (files) => {
      for (const name of AUDIO_FILES) {
        assert.doesNotMatch(files[name], /tinyasr|lombalo|openwakeword|dpdfnet|HOTWORD/i, name);
        assert.doesNotMatch(files[name], /WebSocketClient|MqttClient|BluetoothGatt|HttpURLConnection/, name);
      }
    }));

  it("voice-microphone-no-boot-autostart: BOOT_COMPLETED never starts AlwaysOnVoiceService", () =>
    withGenerated(async (files) => {
      const receiver = must(files, "DailyIconAlarmReceiver.java");
      assert.doesNotMatch(receiver, /AlwaysOnVoiceService/);
      assert.doesNotMatch(receiver, /startService|startForegroundService/);
    }));

  it("generates JUnit tests for pure-Java foundation logic, including sine, WAV and ring contracts", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "audio-foundation-junit-"));

    try {
      await prepareAudioFoundationUnitTests(directory, PACKAGE);
      const junit = await readFile(path.join(directory, "AudioFoundationTest.java"), "utf8");
      assert.match(junit, /@Test/);
      assert.doesNotMatch(junit, /android\.media|AudioRecord/, "unit tests must not need an Android device");

      for (const name of [
        "sineResamples48kTo16kWithContinuousPhase",
        "sineResamples44100To16kAcrossUnevenChunks",
        "fromWavBytesAcceptsMonoPcm16",
        "fromWavBytesAcceptsStereoPcm16",
        "fromWavBytesRejectsTruncatedData",
        "replayFlushesPartialFinalFrame",
        "ringReadsDoNotChangeCounters",
        "legacyAdapterReusesBuffer",
        "resamplerFlushEmitsFinalSample",
        "resamplerFlushCountsDownsampledTail",
      ]) {
        assert.match(junit, new RegExp(`void ${name}\\(\\)`), `JUnit test ${name}`);
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
