import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";
import { prepareSileroVadGate } from "../scripts/native/silero-vad-gate.mjs";

describe("Native voice generators — far-field room capture & utterance continuity", () => {
  it("generates AlwaysOnVoiceService.java with AGC/NS on UNPROCESSED source, 1-frame onset, 12-frame pre-roll, and 950ms pause tolerance", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "always-on-range-"));
    try {
      await prepareAlwaysOnVoiceService(tmpDir, "com.example.testvoice");
      const javaCode = await readFile(path.join(tmpDir, "AlwaysOnVoiceService.java"), "utf8");

      assert.match(javaCode, /package com\.example\.testvoice;/);
      assert.doesNotMatch(javaCode, /if \(!unprocessed && NoiseSuppressor\.isAvailable\(\)\)/);
      assert.doesNotMatch(javaCode, /if \(!unprocessed && AutomaticGainControl\.isAvailable\(\)\)/);
      assert.match(javaCode, /private static final int SPEECH_ONSET_FRAMES = 1;/);
      assert.match(javaCode, /private static final int PRE_ROLL_FRAMES = 12;/);
      assert.match(javaCode, /private static final long SILENCE_END_STANDARD_MS = 950L;/);
      assert.match(javaCode, /boolean speechOnset = useSilero \? neuralSpeech/);
      assert.match(javaCode, /boolean voiceActive = useSilero \? neuralSpeech/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("generates VoiceAudioDsp.kt and KotlinVoicePlugin.kt with far-field preGain up to 8.5x", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kotlin-dsp-range-"));
    try {
      await prepareKotlinVoiceEngine(tmpDir, "com.example.testvoice");
      const dspCode = await readFile(path.join(tmpDir, "VoiceAudioDsp.kt"), "utf8");
      const pluginCode = await readFile(path.join(tmpDir, "KotlinVoicePlugin.kt"), "utf8");

      assert.match(dspCode, /package com\.example\.testvoice/);
      assert.match(dspCode, /fun preGain\(/);
      assert.match(dspCode, /\.coerceIn\(1\.0, 8\.5\)/);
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
      assert.match(vadCode, /else -> 0\.36f/);
      assert.match(vadCode, /"noisy" -> 0\.55f/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("generates offline wake chime & haptic feedback with silent/DND guard, single-cycle lock, echo suppression, and cleanup", async () => {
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