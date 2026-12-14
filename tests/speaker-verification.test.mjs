import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { computeSmartSpeakerThreshold } from "../lib/capacitor/speaker-verification.ts";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";
import { prepareSpeakerVerification } from "../scripts/native/speaker-verification.mjs";

describe("Offline Speaker Verification (Sherpa-ONNX 1.12.34)", () => {
  it("generates SpeakerVerification.kt and KotlinVoicePlugin endpoints with pre-JNI validation, multi-profile storage, and Smart Mode", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "speaker-verify-"));
    try {
      await prepareSpeakerVerification(tmpDir, "com.example.testvoice");
      await prepareKotlinVoiceEngine(tmpDir, "com.example.testvoice");

      const svCode = await readFile(path.join(tmpDir, "SpeakerVerification.kt"), "utf8");
      const pluginCode = await readFile(path.join(tmpDir, "KotlinVoicePlugin.kt"), "utf8");

      assert.match(svCode, /package com\.example\.testvoice/);
      assert.match(svCode, /SpeakerEmbeddingExtractor/);
      assert.match(svCode, /SpeakerEmbeddingManager/);
      assert.match(svCode, /"user:" \+ f\.length\(\) \+ ":" \+ f\.lastModified\(\)/);
      assert.match(svCode, /fun isValidOnnxHeader\(/);
      assert.match(svCode, /fun installModel\(/);
      assert.match(svCode, /fun deleteModel\(/);
      assert.match(svCode, /fun enrollFromMicrophone\(/);
      assert.match(svCode, /fun verifyUtterance\(/);
      assert.match(svCode, /fun computeEffectiveThreshold\(/);
      assert.match(svCode, /fun release\(/);

      for (const method of [
        "getSpeakerVerificationState",
        "setSpeakerVerificationConfig",
        "pickSpeakerModel",
        "deleteSpeakerModel",
        "createSpeakerProfile",
        "enrollSpeakerSample",
        "resetSpeakerProfile",
        "deleteSpeakerProfile",
      ]) {
        assert.ok(pluginCode.includes(`fun ${method}(`), `Missing plugin method ${method}`);
      }
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("integrates speaker verification into AlwaysOnVoiceService for both Sherpa and Vosk utterances with clean teardown", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "speaker-service-"));
    try {
      await prepareAlwaysOnVoiceService(tmpDir, "com.example.testvoice");
      const javaCode = await readFile(path.join(tmpDir, "AlwaysOnVoiceService.java"), "utf8");

      assert.match(javaCode, /SpeakerVerification\.verifyUtterance\(/);
      assert.match(javaCode, /decoder\.recordVerificationAudio\(/);
      assert.match(javaCode, /isAuthorizedSpeakerForUtterance\(/);
      assert.match(javaCode, /SpeakerVerification\.release\(\);/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("adapts Smart Mode thresholds for far-field distance, short utterances, profile dispersion, and TV/media playback", () => {
    assert.equal(
      computeSmartSpeakerThreshold({
        mode: "low",
        meanPower: 500 * 500,
        noiseFloorSq: 30 * 30,
        durationSec: 1.5,
        intraSpread: 0.05,
        speakerPlaying: false,
      }),
      0.36,
    );
    assert.equal(
      computeSmartSpeakerThreshold({
        mode: "balanced",
        meanPower: 500 * 500,
        noiseFloorSq: 30 * 30,
        durationSec: 1.5,
        intraSpread: 0.05,
        speakerPlaying: false,
      }),
      0.46,
    );
    assert.equal(
      computeSmartSpeakerThreshold({
        mode: "high",
        meanPower: 500 * 500,
        noiseFloorSq: 30 * 30,
        durationSec: 1.5,
        intraSpread: 0.05,
        speakerPlaying: false,
      }),
      0.58,
    );

    const closeClean = computeSmartSpeakerThreshold({
      mode: "smart",
      meanPower: 1400 * 1400,
      noiseFloorSq: 40 * 40,
      durationSec: 2.0,
      intraSpread: 0.02,
      speakerPlaying: false,
    });
    const farFieldClean = computeSmartSpeakerThreshold({
      mode: "smart",
      meanPower: 220 * 220,
      noiseFloorSq: 30 * 30,
      durationSec: 0.9,
      intraSpread: 0.1,
      speakerPlaying: false,
    });
    const tvPlaying = computeSmartSpeakerThreshold({
      mode: "smart",
      meanPower: 900 * 900,
      noiseFloorSq: 400 * 400,
      durationSec: 1.8,
      intraSpread: 0.02,
      speakerPlaying: true,
    });

    assert.ok(farFieldClean < closeClean, "Far-field clean speech should get lower threshold");
    assert.ok(tvPlaying > closeClean, "TV/media playback or low SNR should tighten threshold");
    assert.ok(farFieldClean >= 0.34 && tvPlaying <= 0.62);
  });
});
