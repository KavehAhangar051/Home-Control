import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAlwaysOnVoiceServiceJava,
  FAR_FIELD_VOICE_CONFIG,
} from "../scripts/native/always-on-voice-service.mjs";
import {
  buildVoiceAudioDspKotlin,
  VOICE_AUDIO_DSP_CONFIG,
} from "../scripts/native/kotlin-voice-engine.mjs";
import {
  createSileroVadGate,
  DEFAULT_SPEECH_THRESHOLD,
} from "../scripts/native/silero-vad-gate.mjs";

describe("Always-on voice room range and timing", () => {
  it("configures far-field defaults and preserves onset and mid-utterance pauses", () => {
    assert.equal(FAR_FIELD_VOICE_CONFIG.speechOnsetFrames, 1);
    assert.equal(FAR_FIELD_VOICE_CONFIG.silenceEndStandardMs, 950);
    assert.ok(FAR_FIELD_VOICE_CONFIG.preRollFrames >= 4);
    assert.ok(FAR_FIELD_VOICE_CONFIG.farFieldMinRawRms <= 20);

    const javaSrc = buildAlwaysOnVoiceServiceJava();
    assert.match(javaSrc, /SPEECH_ONSET_FRAMES\s*=\s*1/);
    assert.match(javaSrc, /SILENCE_END_STANDARD_MS\s*=\s*950L/);
    assert.match(javaSrc, /PRE_ROLL_FRAMES/);
    assert.match(javaSrc, /recordPreRoll/);
  });

  it("supports room-scale preGain and Silero VAD threshold", () => {
    assert.equal(VOICE_AUDIO_DSP_CONFIG.maxGain, 8.5);
    assert.equal(DEFAULT_SPEECH_THRESHOLD, 0.34);

    const ktSrc = buildVoiceAudioDspKotlin();
    assert.match(ktSrc, /const val MAX_GAIN: Double = 8\.5/);
    assert.match(ktSrc, /const val effectiveFloorPower = max\(noiseFloorSq \* FLOOR_MULTIPLIER, minRoomFloorSq\)/);

    const vad = createSileroVadGate();
    assert.equal(vad.evaluate(0.36, 1000).isSpeech, true);
    assert.equal(vad.evaluate(0.1, 1500).isSpeech, true);
    assert.equal(vad.evaluate(0.1, 2000).isSpeech, false);
  });
});
