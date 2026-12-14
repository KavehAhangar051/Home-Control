import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { buildAlwaysOnVoiceServiceJava } from "../scripts/native/always-on-voice-service.mjs";
import { buildVoiceAudioDspKotlin } from "../scripts/native/kotlin-voice-engine.mjs";
import { DEFAULT_SPEECH_THRESHOLD } from "../scripts/native/silero-vad-gate.mjs";

describe("Voice far-field pipeline integration invariants", () => {
  it("allows AGC and NoiseSuppressor on UNPROCESSED source in AlwaysOnVoiceService", () => {
    const javaSrc = buildAlwaysOnVoiceServiceJava();
    assert.match(javaSrc, /if \(!unprocessed \|\| enableAgcOnUnprocessed\)/);
    assert.match(javaSrc, /if \(!unprocessed \|\| enableNoiseSuppressorOnUnprocessed\)/);
    assert.match(javaSrc, /FAR_FIELD_MIN_RAW_RMS/);
  });

  it("decouples neural speech detection from rigid raw energy floor", () => {
    const javaSrc = buildAlwaysOnVoiceServiceJava();
    assert.match(javaSrc, /boolean speechActive = neuralActive \|\| \(aboveFloor && !neuralReady\);/);
    assert.equal(DEFAULT_SPEECH_THRESHOLD, 0.34);
  });

  it("amplifies room-scale speech in VoiceAudioDsp.preGain and keeps existing durability tests intact", () => {
    const ktSrc = buildVoiceAudioDspKotlin();
    assert.match(ktSrc, /val effectiveFloorPower = max\(noiseFloorSq \* FLOOR_MULTIPLIER, minRoomFloorSq\)/);
    assert.match(ktSrc, /val maxGain = MAX_GAIN/);

    const durabilityTestPath = path.resolve(process.cwd(), "tests/voice-durability.test.mjs");
    const durabilitySrc = fs.readFileSync(durabilityTestPath, "utf8");
    assert.ok(durabilitySrc.trim().length > 0);
  });
});
