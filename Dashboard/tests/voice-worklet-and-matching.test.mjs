import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executeVoiceCommand } from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import {
  extractOrderedSemanticTokens,
  extractVoiceStateIntent,
} from "../features/iot/utils/voiceIntentMatching.ts";
import {
  buildVoiceVadWorkletSource,
  computePcmFrameMetrics,
  normalizeAudioRmsToLevel,
  startWebVoiceAudioMonitor,
  subscribeVoiceAudioLevel,
} from "../lib/audio/voiceAudioWorklet.ts";
import {
  getKotlinVoiceTelemetry,
  prewarmKotlinVoiceGrammar,
} from "../lib/capacitor/kotlin-voice.ts";

describe("AudioWorklet VAD DSP & KotlinVoice JS fallbacks", () => {
  it("strips DC offset and measures RMS/level accurately in computePcmFrameMetrics", () => {
    const dcState = new Float32Array(2);
    const frameLength = 256;
    const dcBiasedSine = new Float32Array(frameLength);

    for (let i = 0; i < frameLength; i++) {
      dcBiasedSine[i] = 0.5 + 0.08 * Math.sin((2 * Math.PI * i) / 32);
    }

    // Warm the 1-pole DC blocker (alpha = 0.995, tau ~ 200 samples) before measuring steady AC RMS.
    for (let block = 0; block < 5; block++) {
      computePcmFrameMetrics(dcBiasedSine, 0, dcState);
    }

    const settled = computePcmFrameMetrics(dcBiasedSine, 0, dcState);

    assert.ok(settled.rms > 0.04 && settled.rms < 0.08);
    assert.ok(settled.level > 0.4 && settled.level <= 1);
    assert.ok(settled.zcr > 0.04 && settled.zcr < 0.15);

    assert.equal(normalizeAudioRmsToLevel(0), 0);
    assert.equal(normalizeAudioRmsToLevel(10), 1);
  });

  it("emits a valid AudioWorkletProcessor definition and handles non-browser monitors cleanly", async () => {
    const source = buildVoiceVadWorkletSource();
    assert.match(source, /registerProcessor\("home-control-voice-vad"/);
    assert.match(source, /0\.995/);

    const observed = [];
    const unsubscribe = subscribeVoiceAudioLevel((frame) => observed.push(frame));
    const stopMonitor = await startWebVoiceAudioMonitor();

    stopMonitor();
    unsubscribe();

    assert.equal(observed.length, 1);
    assert.deepEqual(observed[0], { level: 0, speaking: false });
  });

  it("returns safe null fallbacks for KotlinVoice plugin outside Android runtime", async () => {
    const [prewarmResult, telemetry] = await Promise.all([
      prewarmKotlinVoiceGrammar({ grammarPhrases: ["لامپ روشن"] }),
      getKotlinVoiceTelemetry(),
    ]);

    assert.equal(prewarmResult, null);
    assert.equal(telemetry, null);
  });
});

describe("Persian Vosk split-syllable recovery in voice command matching", () => {
  it("merges split Vosk tokens like رو شن، خا موش، اش پز خونه، در وازه، and اتاق خاب", () => {
    assert.deepEqual(extractOrderedSemanticTokens("لامپ رو شن کن"), ["لامب", "روشن"]);
    assert.deepEqual(extractOrderedSemanticTokens("لامپ اش پز خونه خا موش"), [
      "لامب",
      "اشپزخانه",
      "خاموش",
    ]);
    assert.deepEqual(extractOrderedSemanticTokens("در وازه رو باز کن"), ["دروازه", "روشن"]);
    assert.deepEqual(extractOrderedSemanticTokens("اتاق خاب روشنه"), ["اتاق", "خواب", "روشن"]);

    const intent = extractVoiceStateIntent("چراغ پنج ره رو خا موش کن");
    assert.equal(intent.targetState, false);
    assert.equal(intent.subject, "چراغ پنجره");
  });

  it("executes real device switches even when Vosk splits target syllables", () => {
    const segments = [
      { id: "s1", title: "لامپ", pin: "2", group: "اتاق خواب", state: false },
      { id: "s2", title: "روشویی", pin: "4", group: "آشپزخانه", state: true },
      { id: "s3", title: "دروازه", pin: "5", group: "حیاط", state: false },
    ];
    const dispatched = [];

    const recordSingle = (pin, state) => {
      dispatched.push({ pin, state });

      return true;
    };

    const recordBatch = (actions) => {
      for (const action of actions) {
        dispatched.push({ pin: action.targetPin, state: action.actionOn });
      }

      return true;
    };

    const first = executeVoiceCommand("لامپ اتاق خاب رو شن کن", {
      voiceCommands: [],
      macros: [],
      segments,
      safeGroupNames: ["اتاق خواب", "آشپزخانه", "حیاط"],
      handleSetPinState: recordSingle,
      handleBatchPinState: recordBatch,
      showToast: () => undefined,
    });

    const second = executeVoiceCommand("در وازه رو باز کن", {
      voiceCommands: [],
      macros: [],
      segments,
      safeGroupNames: ["اتاق خواب", "آشپزخانه", "حیاط"],
      handleSetPinState: recordSingle,
      handleBatchPinState: recordBatch,
      showToast: () => undefined,
    });

    assert.equal(first.matched, true);
    assert.equal(second.matched, true);
    assert.deepEqual(dispatched, [
      { pin: "2", state: true },
      { pin: "5", state: true },
    ]);
  });
});
