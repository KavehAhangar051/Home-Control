import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";
import { prepareSileroVadGate } from "../scripts/native/silero-vad-gate.mjs";

describe("Native voice generators — far-field room capture & utterance continuity", () => {
  it("generates AlwaysOnVoiceService.java with room capture, adaptive onset, 12-frame pre-roll, and bounded endpoints", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "always-on-range-"));
    try {
      await prepareAlwaysOnVoiceService(tmpDir, "com.example.testvoice");
      const javaCode = await readFile(path.join(tmpDir, "AlwaysOnVoiceService.java"), "utf8");

      assert.match(javaCode, /package com\.example\.testvoice;/);
      assert.doesNotMatch(javaCode, /if \(!unprocessed && NoiseSuppressor\.isAvailable\(\)\)/);
      assert.doesNotMatch(javaCode, /if \(!unprocessed && AutomaticGainControl\.isAvailable\(\)\)/);
      assert.match(javaCode, /private static final int SPEECH_ONSET_FRAMES = 2;/);
      assert.match(javaCode, /requiredOnset = \(subNow < wakeArmedUntilMs \|\| strongSpeechFrame\) \? 1 : SPEECH_ONSET_FRAMES/);
      assert.match(javaCode, /private static final int PRE_ROLL_FRAMES = 12;/);
      assert.match(javaCode, /SILENCE_END_STANDARD_MS = 620L/);
      assert.match(javaCode, /if \(useSilero\) \{\s+sileroNeedsReset = true;\s+VoiceAudioDsp\.recordSileroFrameEvaluated\(\);\s+speechOnset = sileroVadGate\.acceptPcm16/);
      assert.match(javaCode, /voiceActive = sileroVadGate\.acceptPcm16\(readChunk, offset, subLen\)/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("generates VoiceAudioDsp.kt and KotlinVoicePlugin.kt with bounded far-field preGain", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kotlin-dsp-range-"));
    try {
      await prepareKotlinVoiceEngine(tmpDir, "com.example.testvoice");
      const dspCode = await readFile(path.join(tmpDir, "VoiceAudioDsp.kt"), "utf8");
      const pluginCode = await readFile(path.join(tmpDir, "KotlinVoicePlugin.kt"), "utf8");

      assert.match(dspCode, /package com\.example\.testvoice/);
      assert.match(dspCode, /fun preGain\(/);
      assert.match(dspCode, /val maxGain = if \(hardwareAgcActive\) 3\.2 else 10\.0/);
      assert.match(dspCode, /coerceIn\(1\.0, maxGain\)/);
      assert.doesNotMatch(dspCode, /if \(!speechBand \|\| power < 40\.0 \* 40\.0 \|\| power < floorPower \* 2\.56\) return 1\.0/);
      assert.match(pluginCode, /@CapacitorPlugin\(name = "KotlinVoice"\)/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("generates SileroVadGate.kt with room-sensitive thresholds", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "silero-vad-"));
    try {
      await prepareSileroVadGate(tmpDir, "com.example.testvoice");
      const vadCode = await readFile(path.join(tmpDir, "SileroVadGate.kt"), "utf8");

      assert.match(vadCode, /"quiet" -> 0\.30f/);
      assert.match(vadCode, /else -> 0\.38f/);
      assert.match(vadCode, /"noisy" -> 0\.52f/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("generates offline wake chime & haptic feedback respecting silent/DND mode, anti-self-trigger, and cleanup", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "wake-feedback-"));
    try {
      await prepareAlwaysOnVoiceService(tmpDir, "com.example.testvoice");
      await prepareKotlinVoiceEngine(tmpDir, "com.example.testvoice");
      const javaCode = await readFile(path.join(tmpDir, "AlwaysOnVoiceService.java"), "utf8");
      const pluginCode = await readFile(path.join(tmpDir, "KotlinVoicePlugin.kt"), "utf8");

      assert.match(javaCode, /PREF_WAKE_FEEDBACK_ENABLED = "always_on_wake_feedback_enabled"/);
      assert.match(javaCode, /AudioTrack\.MODE_STATIC/);
      assert.match(javaCode, /AudioManager\.RINGER_MODE_SILENT/);
      assert.match(javaCode, /AudioManager\.RINGER_MODE_NORMAL/);
      assert.match(javaCode, /INTERRUPTION_FILTER_ALL/);
      assert.match(javaCode, /wakeFeedbackPlayedInCycle/);
      assert.match(javaCode, /if \(subNow < ignoreMicUntilMs\)/);
      assert.match(javaCode, /releaseWakeFeedbackResources\(\);/);
      assert.match(pluginCode, /call\.hasOption\("wakeFeedbackEnabled"\)/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
