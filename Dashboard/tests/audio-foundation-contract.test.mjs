import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareNativePermissionsPlugin } from "../scripts/native/android-runtime-permissions.mjs";
import {
  prepareAudioFoundation,
  prepareAudioFoundationUnitTests,
} from "../scripts/native/audio-foundation.mjs";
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
    prepareAudioFoundation,
    prepareNativePermissionsPlugin,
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
      const missing = path.join(
        root,
        "nested",
        "app",
        "src",
        "test",
        "java",
        "com",
        "example",
        "audiofoundation",
      );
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

      assert.equal(
        total,
        1,
        "exactly one AudioRecord constructor call in the whole generated tree",
      );
    }));

  it("review-2 float-contract: AudioFrame stores normalized float pcmFloat and the pipeline has no double round-trip", () =>
    withGenerated(async (files) => {
      const frame = must(files, "AudioFrame.java");
      assert.match(frame, /final float\[\] pcmFloat;/);
      assert.doesNotMatch(frame, /short\[\] pcm16/);
      const pipeline = must(files, "AudioFramePipeline.java");
      assert.doesNotMatch(pipeline, /floatToPcm16\(/, "pipeline must not convert back to short");
      assert.doesNotMatch(
        pipeline,
        /short\[\]\s+\w+\s*=\s*new short/,
        "pipeline must not allocate short output",
      );
      const resampler = must(files, "LinearMonoResampler.java");
      assert.doesNotMatch(resampler, /short/, "resampler works on float only");
      const ring = must(files, "PreRollRingBuffer.java");
      assert.doesNotMatch(ring, /short\[\]/);
      const adapter = must(files, "LegacyPcm16SinkAdapter.java");
      assert.match(adapter, /floatToPcm16\(/, "float to PCM16 happens only at the legacy boundary");
      assert.match(
        adapter,
        /private final short\[\] outBuffer/,
        "legacy adapter reuses one buffer",
      );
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
      // createRecord was the legacy factory for the removed always-on service (Phase 8A); it must stay absent.
      assert.doesNotMatch(owner, /createRecord\(/);
    }));

  it("review-3 owner-drop-tracking: read errors feed discontinuity counters and close is safe against a blocked read", () =>
    withGenerated(async (files) => {
      const owner = must(files, "AudioRecordOwner.java");
      const next = methodBody(owner, "public boolean nextFrame(AudioFrame target)");
      assert.match(next, /markDiscontinuity\(/, "read failure marks a discontinuity");
      assert.match(
        next,
        /reading\.set\(true\)|reading\.set\(false\)/,
        "reader tracks blocking state",
      );
      const close = methodBody(owner, "public void close()");
      assert.match(close, /closed = true/);
      assert.doesNotMatch(
        close,
        /record\.release\(\)/,
        "release happens on the reader path, not while read() may run",
      );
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

  it("scope guard: no TinyASR, Lombalo, KWS, DPDFNet or new hardware writer in the foundation sources", () =>
    withGenerated(async (files) => {
      for (const name of AUDIO_FILES) {
        assert.doesNotMatch(files[name], /tinyasr|lombalo|openwakeword|dpdfnet|HOTWORD/i, name);
        assert.doesNotMatch(
          files[name],
          /WebSocketClient|MqttClient|BluetoothGatt|HttpURLConnection/,
          name,
        );
      }
    }));

  it("voice-microphone-no-boot-autostart: BOOT_COMPLETED never starts AlwaysOnVoiceService", () =>
    withGenerated(async (files) => {
      const receiver = must(files, "DailyIconAlarmReceiver.java");
      assert.doesNotMatch(receiver, /AlwaysOnVoiceService/);
      assert.doesNotMatch(receiver, /startService|startForegroundService/);
    }));

  it("voice-aec-ns: owner attaches AEC/NS only for processed sources and releases them", () =>
    withGenerated(async (files) => {
      const owner = must(files, "AudioRecordOwner.java");
      assert.match(owner, /import android\.media\.audiofx\.AcousticEchoCanceler;/);
      assert.match(owner, /import android\.media\.audiofx\.NoiseSuppressor;/);
      assert.match(owner, /AcousticEchoCanceler\.isAvailable\(\)/);
      assert.match(owner, /AcousticEchoCanceler\.create\(record\.getAudioSessionId\(\)\)/);
      assert.match(owner, /NoiseSuppressor\.isAvailable\(\)/);
      assert.match(owner, /NoiseSuppressor\.create\(record\.getAudioSessionId\(\)\)/);
      assert.match(
        owner,
        /source != MediaRecorder\.AudioSource\.UNPROCESSED/,
        "effects stay off for the UNPROCESSED source",
      );
      assert.doesNotMatch(owner, /AutomaticGainControl/, "AGC must never be attached");
      const releaseBody = methodBody(owner, "private void releaseEffects()");
      assert.match(releaseBody, /echoCanceler\.release\(\)/);
      assert.match(releaseBody, /noiseSuppressor\.release\(\)/);
      assert.match(releaseBody, /echoCanceler = null/);
      assert.match(releaseBody, /noiseSuppressor = null/);
    }));

  it("generates JUnit tests for pure-Java foundation logic, including sine, WAV and ring contracts", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "audio-foundation-junit-"));

    try {
      await prepareAudioFoundationUnitTests(directory, PACKAGE);
      const junit = await readFile(path.join(directory, "AudioFoundationTest.java"), "utf8");
      assert.match(junit, /@Test/);
      assert.doesNotMatch(
        junit,
        /android\.media|AudioRecord/,
        "unit tests must not need an Android device",
      );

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
