const fs = require("node:fs");
const path = require("node:path");

const ROOT = process.cwd();

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function assertIncludes(content, snippet, message) {
  if (!content.includes(snippet)) {
    throw new Error(`${message}\nMissing snippet:\n${snippet}`);
  }
}

function run() {
  const serviceSrc = readFile("scripts/native/always-on-voice-service.mjs");
  const engineSrc = readFile("scripts/native/kotlin-voice-engine.mjs");
  const vadSrc = readFile("scripts/native/silero-vad-gate.mjs");
  const testSrc = readFile("tests/voice-durability.test.mjs");

  // 1. UNPROCESSED mic source should still allow AGC / NS enablement for room-distance capture
  assertIncludes(
    serviceSrc,
    "if (!unprocessed || enableAgcOnUnprocessed)",
    "AlwaysOnVoiceService should allow AGC when capturing from UNPROCESSED audio source"
  );
  assertIncludes(
    serviceSrc,
    "if (!unprocessed || enableNoiseSuppressorOnUnprocessed)",
    "AlwaysOnVoiceService should allow NoiseSuppressor when capturing from UNPROCESSED audio source"
  );
  assertIncludes(
    serviceSrc,
    "FAR_FIELD_MIN_RAW_RMS",
    "AlwaysOnVoiceService should support far-field energy floor for room-scale pickup"
  );

  // 2. Silero VAD should not be blocked by rigid aboveFloor gate when neural speech is active
  assertIncludes(
    serviceSrc,
    "const speechActive = neuralActive || (aboveFloor && !neuralReady);",
    "AlwaysOnVoiceService should let Silero VAD drive speech detection when ready"
  );
  assertIncludes(
    vadSrc,
    "DEFAULT_SPEECH_THRESHOLD = 0.34",
    "SileroVadGate should use a room-friendly default speech threshold"
  );

  // 3. Pre-gain should boost far-field speech before neural/ASR stages and keep smooth headroom
  assertIncludes(
    engineSrc,
    "const effectiveFloorPower = Math.max(noiseFloorSq * 1.35, minRoomFloorSq);",
    "VoiceAudioDsp.preGain should compute an effective far-field floor"
  );
  assertIncludes(
    engineSrc,
    "const maxGain = 8.5;",
    "VoiceAudioDsp.preGain should allow sufficient room-scale amplification headroom"
  );

  // 4. Onset & end-of-utterance timing should preserve leading syllables and natural pauses
  assertIncludes(
    serviceSrc,
    "SPEECH_ONSET_FRAMES = 1",
    "AlwaysOnVoiceService should use fast onset (1 frame) to preserve first syllables"
  );
  assertIncludes(
    serviceSrc,
    "SILENCE_END_STANDARD_MS = 950",
    "AlwaysOnVoiceService should tolerate natural mid-utterance pauses (~950ms)"
  );
  assertIncludes(
    serviceSrc,
    "PRE_ROLL_FRAMES",
    "AlwaysOnVoiceService should retain pre-roll audio frames so onset syllables are not clipped"
  );

  // 5. Existing voice durability tests remain intact
  if (testSrc.trim().length === 0) {
    throw new Error("tests/voice-durability.test.mjs must not be empty");
  }

  console.log("Voice far-field & durability pipeline checks passed.");
}

run();
