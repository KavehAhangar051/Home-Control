import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AlwaysOnVoiceService, VoiceAudioDsp } from "../scripts/native/always-on-voice-service.mjs";
import { createSileroVadGate } from "../scripts/native/silero-vad-gate.mjs";

function makeVoiceFrame(amplitude = 180, samples = 320, freqHz = 320, sampleRate = 16000) {
  const out = new Int16Array(samples);
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate;
    const v = Math.sin(2 * Math.PI * freqHz * t) * amplitude;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v)));
  }
  return out;
}

function makeQuietFrame(amplitude = 8, samples = 320) {
  const out = new Int16Array(samples);
  for (let i = 0; i < samples; i++) {
    out[i] = i % 2 === 0 ? amplitude : -amplitude;
  }
  return out;
}

describe("VoiceAudioDsp & AlwaysOnVoiceService room-range and speech continuity", () => {
  it("applies meaningful preGain to quiet room speech without blowing up static noise", () => {
    const dsp = new VoiceAudioDsp();
    const quietSpeech = makeVoiceFrame(65);
    const boosted = dsp.preGain(quietSpeech, 200);
    const quietNoise = makeQuietFrame(8);
    const noiseAfterGain = dsp.preGain(quietNoise, 120);

    const inputPeak = Math.max(...quietSpeech.map((v) => Math.abs(v)));
    const boostedPeak = Math.max(...boosted.map((v) => Math.abs(v)));
    const noisePeak = Math.max(...noiseAfterGain.map((v) => Math.abs(v)));

    assert.ok(boostedPeak > inputPeak * 2.5, "quiet room speech should receive strong pre-gain");
    assert.ok(noisePeak < 120, "low static noise floor should stay bounded");
  });

  it("allows Silero VAD speech onset at low room amplitude without high energy gating", () => {
    const service = new AlwaysOnVoiceService({
      sileroVadGate: createSileroVadGate({
        enabled: true,
        threshold: 0.35,
        predictProbability: () => 0.88,
      }),
    });

    const lowAmpSpeech = makeVoiceFrame(70);
    const result = service.evaluateFrame(lowAmpSpeech, { noiseFloorRms: 14 });

    assert.equal(result.neuralSpeech, true);
    assert.equal(result.speechDetected, true);
  });

  it("preserves short mid-sentence pauses without early cut-off", () => {
    const service = new AlwaysOnVoiceService({
      silenceEndStandardMs: 1100,
    });

    const pauseMs = service.resolveSilenceEndMs({
      hasWakePhrase: true,
      conversationGuardActive: true,
      elapsedSpeechMs: 1200,
    });

    assert.ok(pauseMs >= 1100, "silence timeout should allow natural mid-phrase pauses");
  });
});
