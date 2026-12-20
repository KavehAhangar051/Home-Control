import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { executeVoiceCommandFromCandidates } from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { buildVoskGrammarHints } from "../features/iot/utils/voiceIntentMatching.ts";
import { AudioContextManager } from "../lib/audio/context.ts";

const ROOT = process.cwd();

function readProjectFile(relPath) {
  return readFileSync(resolve(ROOT, relPath), "utf8");
}

describe("Native voice battery & latency architecture contracts", () => {
  it("short-circuits idle silence before Silero ONNX & preGain and caps idle DMA reads", () => {
    const serviceSrc = readProjectFile("scripts/native/always-on-voice-service.mjs");
    const dspSrc = readProjectFile("scripts/native/kotlin-voice-engine.mjs");
    const vadSrc = readProjectFile("scripts/native/silero-vad-gate.mjs");

    // Stage 1 batch acoustic pre-gate skips DC-block, preGain, and Silero ONNX during idle silence
    assert.match(dspSrc, /fun computeBatchAcousticStats\(/);
    assert.match(serviceSrc, /VoiceAudioDsp\.computeBatchAcousticStats\(/);
    assert.match(serviceSrc, /batchMeanSq < batchQuietPowerSq && batchPeakAc < batchQuietPeak/);

    // Always-on idle microphone reads are capped at 64ms, including screen-off listening.
    assert.match(serviceSrc, /IDLE_BATCH_FRAMES = 2; \/\/ Cap blocking idle reads at 64ms/);
    assert.match(serviceSrc, /desiredReadSamples = FRAME_SAMPLES \* IDLE_BATCH_FRAMES/);
    assert.doesNotMatch(serviceSrc, /DEEP_IDLE_BATCH_FRAMES|ULTRA_IDLE_BATCH_FRAMES/);

    // On-demand PARTIAL_WAKE_LOCK: released while screen is ON and idle
    assert.match(serviceSrc, /private synchronized void releaseWakeLock\(\)/);
    assert.match(serviceSrc, /if \(!cachedScreenOff\) \{\s*releaseWakeLock\(\);/);

    // Targeted config reload avoids tearing down healthy decoder/audio hardware unnecessarily
    assert.match(serviceSrc, /activeSensitivity/);
    assert.match(serviceSrc, /activeEngineSignature/);

    // Silero VAD dirty guard makes repeated reset() calls zero-cost during silence
    assert.match(vadSrc, /private var dirty = false/);
    assert.match(vadSrc, /if \(!dirty && filled == 0\) return/);
  });

  it("enforces faster endpointing and blocking push-to-talk reads without busy-wait spin", () => {
    const serviceSrc = readProjectFile("scripts/native/always-on-voice-service.mjs");
    const permsSrc = readProjectFile("scripts/native/android-runtime-permissions.mjs");
    const dspSrc = readProjectFile("scripts/native/kotlin-voice-engine.mjs");
    const bridgeSrc = readProjectFile("features/iot/hooks/useAlwaysOnVoiceBridge.ts");

    // Faster endpointing thresholds
    assert.match(serviceSrc, /COMMAND_PARTIAL_PROBE_INTERVAL_MS = 64L/);
    assert.match(serviceSrc, /WAKE_PARTIAL_PROBE_INTERVAL_MS = 48L/);
    assert.match(serviceSrc, /decoder\.waitingForWake\s+\? WAKE_PARTIAL_PROBE_INTERVAL_MS\s+: COMMAND_PARTIAL_PROBE_INTERVAL_MS/);
    assert.match(serviceSrc, /SILENCE_END_FAST_MS = 200L/);
    assert.match(serviceSrc, /SILENCE_END_STABLE_PARTIAL_MS = 160L/);
    assert.match(serviceSrc, /stablePartialHits >= 2[\s\S]*SILENCE_END_STABLE_PARTIAL_MS/);
    assert.match(serviceSrc, /partialMatch == 1\)[\s\S]*wakeArmedUntilMs = SystemClock\.elapsedRealtime\(\) \+ WAKE_ARMED_WINDOW_MS/);
    assert.match(serviceSrc, /else if \(wakeOnlyDetected\)[\s\S]*wakeArmedUntilMs = SystemClock\.elapsedRealtime\(\) \+ WAKE_ARMED_WINDOW_MS/);
    assert.match(serviceSrc, /recordAlwaysOnRecognitionLatencyMs\(/);
    assert.match(serviceSrc, /recordAlwaysOnDispatchQueueMs\(/);
    assert.match(bridgeSrc, /native-result-to-action-dispatch=/);
    assert.match(dspSrc, /alwaysOnEngine", "vosk"/);
    assert.match(dspSrc, /lastAlwaysOnRecognitionLatencyMs/);
    assert.match(dspSrc, /lastAlwaysOnDispatchQueueMs/);
    assert.doesNotMatch(serviceSrc, /SILENCE_END_SHERPA_SHORT_MS|SherpaAsrEngine|SherpaSessions/);
    assert.match(serviceSrc, /SILENCE_END_STANDARD_MS = 620L/);

    // Push-to-talk uses blocking AudioRecord.read with explicit requestStop() unblock instead of READ_NON_BLOCKING + sleep spin
    assert.doesNotMatch(permsSrc, /READ_NON_BLOCKING/);
    assert.match(permsSrc, /void requestStop\(\)/);
    assert.match(permsSrc, /pcm\.getNoiseFloorSq\(\)/);

    // ManualPcm stops faster once speech tail settles
    assert.match(dspSrc, /var noiseFloorSq = 900\.0/);
    assert.match(dspSrc, /val silenceStopSamples = if \(voiced >= 4800\) 8800 else 10400/);
  });

  it("enables higher-accuracy decoding, silence trimming, 5-best Vosk alternatives, and AGC-safe preGain", () => {
    const sherpaSrc = readProjectFile("scripts/native/sherpa-asr-engine.mjs");
    const speakerSrc = readProjectFile("scripts/native/speaker-verification.mjs");
    const serviceSrc = readProjectFile("scripts/native/always-on-voice-service.mjs");
    const permsSrc = readProjectFile("scripts/native/android-runtime-permissions.mjs");
    const dspSrc = readProjectFile("scripts/native/kotlin-voice-engine.mjs");

    // Sherpa uses adaptive 2..4 CPU threads, modified_beam_search for transducer only (greedy_search for CTC), and silence trimming
    assert.match(sherpaSrc, /availableProcessors\(\)\.coerceIn\(2, 4\)/);
    assert.match(sherpaSrc, /decodingMethod = if \(isTransducer\) "modified_beam_search" else "greedy_search"/);
    assert.match(sherpaSrc, /maxActivePaths = 4/);
    assert.match(sherpaSrc, /VoiceAudioDsp\.trimSilenceBounds\(/);

    // Speaker verification trims silence before embedding extraction
    assert.match(speakerSrc, /VoiceAudioDsp\.trimSilenceBounds\(/);

    // Vosk 3-best alternatives in always-on (2-best for wake) and 5-best in push-to-talk
    assert.match(serviceSrc, /setMaxAlternatives\(3\)/);
    assert.match(serviceSrc, /wake\.setMaxAlternatives\(2\)/);
    assert.match(permsSrc, /setMaxAlternatives\(5\)/);

    // Hardware AGC aware preGain avoids double-AGC clipping
    assert.match(dspSrc, /hardwareAgcActive: Boolean = false/);
    assert.match(serviceSrc, /hardwareAgcActive = agc\.getEnabled\(\)/);
  });

  it("defaults new installs to balanced always-on sensitivity and pauses hidden sensor recorder", () => {
    const prefsSrc = readProjectFile("features/iot/hooks/usePreferencesStore.ts");
    const recorderSrc = readProjectFile("features/iot/components/analytics/SensorAnalyticsRecorder.tsx");

    assert.match(prefsSrc, /alwaysOnSensitivity:\s*"balanced"/);
    assert.match(recorderSrc, /visibilitychange/);
    assert.match(recorderSrc, /stopSamplingInterval\(\)/);
  });
});

describe("Persian voice grammar & N-best accuracy", () => {
  it("generates imperative Persian phrases, colloquial wake variants, and terminates with [unk]", () => {
    const hints = buildVoskGrammarHints({
      wakeWord: "هی خانه",
      segments: [
        { id: "1", title: "لامپ پذیرایی", type: "switch", pin: 12 },
        { id: "2", title: "دما", type: "analog_input", pin: 34 },
      ],
      groupNames: ["آشپزخانه"],
      voiceCommands: [],
    });

    assert.equal(hints.at(-1), "[unk]");
    assert.ok(hints.includes("لامپ پذیرایی روشن کن"), "expected imperative ON form");
    assert.ok(hints.includes("لامپ پذیرایی خاموش کن"), "expected imperative OFF form");
    assert.ok(hints.includes("لامپ پذیرایی رو روشن کن"), "expected colloquial رو روشن کن form");
    assert.ok(hints.includes("ای خانه"), "expected colloquial ای wake variant");
    assert.ok(hints.includes("های خانه"), "expected colloquial های wake variant");
    assert.ok(hints.includes("ای خونه"), "expected colloquial خونه wake variant");
    assert.ok(!hints.includes("دما روشن کن"), "read-only analog sensors must stay excluded");
    assert.ok(hints.length <= 320, `expected <= 320 entries by default, got ${hints.length}`);
  });

  it("promotes a stronger N-best candidate cleanly without double dispatch and respects conversation guard", () => {
    const dispatched = [];
    const toasts = [];
    const context = {
      segments: [
        { id: "s1", title: "لامپ پذیرایی", type: "switch", pin: "12", state: false, groupId: "g1" },
        { id: "s2", title: "کولر اتاق", type: "switch", pin: "14", state: false, groupId: "g1" },
      ],
      groups: [{ id: "g1", name: "سالن" }],
      voiceCommands: [],
      handleSetPinState(pin, state) {
        dispatched.push({ pin, state });
        return { ok: true };
      },
      showToast(message, type) {
        toasts.push({ message, type });
      },
    };

    // Candidate 0 is noisy/unmatched, candidate 2 is an exact valid Persian command
    const res = executeVoiceCommandFromCandidates(
      ["نام پذیری", "لامپ پذیری", "لامپ پذیرایی روشن کن"],
      context,
      { mode: "conversational" },
    );

    assert.equal(res.matched, true);
    assert.equal(res.dispatchedCount, 1);
    assert.deepEqual(dispatched, [{ pin: "12", state: true }]);
    assert.equal(toasts.length, 1);

    // Conversation guard still blocks human-addressed speech & negations
    const guarded = executeVoiceCommandFromCandidates(
      ["عزیزم لامپ پذیرایی رو روشن نکن"],
      context,
      { mode: "conversational" },
    );

    assert.equal(guarded.matched, false);
    assert.equal(guarded.dispatchedCount, 0);
    assert.equal(dispatched.length, 1);
  });
});

describe("AudioContextManager idle power suspension", () => {
  it("auto-suspends after idle timeout when ambient audio is off and fires onSuspend hook", async () => {
    let suspendCalls = 0;
    let onSuspendFired = 0;
    let fakeCtxState = "running";

    const fakeCtx = {
      get state() {
        return fakeCtxState;
      },
      sampleRate: 48_000,
      currentTime: 0,
      destination: {},
      createBuffer: () => ({}),
      createBufferSource: () => ({
        buffer: null,
        connect() {},
        start() {},
        disconnect() {},
        onended: null,
      }),
      resume: async () => {
        fakeCtxState = "running";
      },
      suspend: async () => {
        suspendCalls += 1;
        fakeCtxState = "suspended";
      },
    };

    const originalWindow = globalThis.window;
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    const scheduled = [];

    try {
      globalThis.window = {
        AudioContext: class {
          constructor() {
            return fakeCtx;
          }
        },
      };
      globalThis.setTimeout = (fn, delay) => {
        const handle = { fn, delay, cleared: false };
        scheduled.push(handle);
        return handle;
      };
      globalThis.clearTimeout = (handle) => {
        if (handle) handle.cleared = true;
      };

      const mgr = new AudioContextManager();
      let ambientPlaying = false;
      mgr.setCanAutoSuspend(() => !ambientPlaying);
      mgr.setOnSuspend(() => {
        onSuspendFired += 1;
      });

      // Running context schedules 12s idle suspend
      mgr.unlock();
      assert.equal(scheduled.length, 1);
      assert.equal(scheduled[0].delay, 12_000);

      // While ambient music is active, timer firing must NOT suspend
      ambientPlaying = true;
      scheduled[0].fn();
      assert.equal(suspendCalls, 0);
      assert.equal(onSuspendFired, 0);

      // Once ambient is off and a click plays, firing the idle timer suspends and notifies listener
      ambientPlaying = false;
      mgr.runWithContext(() => {});
      const latest = scheduled.at(-1);
      assert.equal(latest.cleared, false);
      latest.fn();

      assert.equal(suspendCalls, 1);
      assert.equal(onSuspendFired, 1);
      assert.equal(fakeCtxState, "suspended");
    } finally {
      globalThis.window = originalWindow;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });
});
