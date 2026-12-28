import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("Phase 10D: early wake, fast noise cancel, context biasing, VAD tuning & event-driven UI", () => {
  it("adds soft Persian heh folding only in fuzzy branch without hardcoding default phrase", async () => {
    const src = await readFile(new URL("../scripts/native/wake-word.mjs", import.meta.url), "utf8");
    assert.match(src, /private static String softGlottalFold\(/);
    assert.match(src, /matcherHandlesSoftPersianHehDropWithoutCommonFalsePositives/);
    const matcherStart = src.indexOf("const PERSIAN_WAKE_PHRASE_MATCHER");
    const matcherEnd = src.indexOf("const WAKE_WORD_DETECTION_EVENT");
    assert.equal(src.slice(matcherStart, matcherEnd).includes("هی خانه"), false);
  });

  it("tunes Silero VAD thresholds and minimum 704ms pre-roll", async () => {
    const vad = await readFile(
      new URL("../scripts/native/silero-vad-rust.mjs", import.meta.url),
      "utf8",
    );
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    assert.match(vad, /DEFAULT_SPEECH_ON_THRESHOLD\s*=\s*0\.30f/);
    assert.match(vad, /MAX_CONSECUTIVE_SILENCE_SKIPS\s*=\s*31/);
    assert.match(vad, /ENERGY_GATE_PROBE_INTERVAL_CHUNKS\s*=\s*16/);
    assert.match(vad, /ENERGY_GATE_PROBE_INTERVAL_STEADY_CHUNKS\s*=\s*32/);
    assert.match(vad, /energyGateSkipsSilentChunksAndForceFeedsPeriodically/);
    assert.match(vad, /steadyQuietExtendsProbeIntervalAndSpeechResetsIt/);
    assert.match(vad, /DEFAULT_SPEECH_OFF_THRESHOLD\s*=\s*0\.22f/);
    assert.match(manager, /MIN_PRE_ROLL_FRAMES\s*=\s*22/);
  });

  it("enables early partial wake (state-only), fast cancelSession timeout, and context biasing", async () => {
    const orch = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    assert.match(orch, /wake_detected_early/);
    assert.match(orch, /cancelUnmatchedWakeCapture/);
    assert.match(orch, /asrEngine\.cancelSession\(\)/);
    assert.match(orch, /startSessionWithBias\(/);
    assert.match(orch, /earlyWakeTriggersOnPartialAndCancelsNothingUntilFinal/);
    assert.match(orch, /wakeTimeoutWithLaggingPartialsFinishesAndMatchesFinalTranscript/);
    assert.match(orch, /heardSpeechDuringCapture/);
    assert.match(orch, /hasSpeechEnergy/);
    assert.match(orch, /unmatchedNoiseCancelsFastWithoutCallingFinishSession/);
    assert.match(orch, /shortNoiseBurstWithEmptyPartialsFastCancels/);
    assert.match(orch, /preRollReplayBatchesFramesIntoEngineChunks/);
    assert.match(orch, /hasCompleteCommandAction\(lastPartialTranscript\)/);
    assert.match(orch, /earlyEndpointWaitsForAnActionWordOnMidCommandPauses/);
    assert.match(orch, /recentRejectedCommands\(\)/);
    assert.match(orch, /lastWakeLatencyMs\(\)/);
    assert.match(orch, /rejectedCommandsAreRecordedAndBounded/);
    assert.equal(orch.includes("commandGuard.evaluate(lastPartialTranscript"), false);
  });

  it("acknowledges a repeated wake phrase instantly instead of decoding it as a command", async () => {
    const orch = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    assert.match(orch, /wake_detected_repeat/);
    assert.match(orch, /WakeWordDetectionEvent repeatWake = wakeWordDetector\.evaluateTranscript\(/);
    assert.match(orch, /repeatWake\.wakeOnly\(\)/);
    assert.match(orch, /lastRejectReason = "wake_only_repeat";/);
    // The repeat must re-arm the window and stay inside the same capture.
    assert.match(orch, /emitWakeDetectedIfNeeded\(frame\.timestampNs\);\s*armFollowUpWindow\(frame\.timestampNs\);/);
  });

  it("endpoints streamed commands on a stable partial instead of the command window", async () => {
    const orch = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    assert.match(orch, /COMMAND_MATCH_SETTLE_MS = 140L;/);
    assert.match(orch, /setKnownCommandPhrases\(/);
    assert.match(orch, /streamingKnownCommandMatchFinalizesImmediatelyWithoutTimeout/);
    assert.match(orch, /streamingKnownCommandPrefixGuardWaitsForLongerCommand/);
    assert.match(orch, /COMMAND_SILENCE_ENDPOINT_MS = 280L;/);
    assert.match(orch, /COMMAND_PARTIAL_QUIET_MS = 190L;/);
    assert.match(orch, /COMMAND_UTTERANCE_ENDPOINT_MS = 800L;/);
    assert.match(orch, /COMMAND_UTTERANCE_STABLE_ENDPOINT_MS = 950L;/);
    assert.match(orch, /hasSpeakableCommandShape\(lastPartialTranscript\)/);
    assert.match(orch, /stableUtteranceWithoutActionWordFinishesOnTierTwoEndpoint/);
    assert.match(orch, /tierTwoNoiseResistantFallbackFinishesWithoutCommandWindowTimeout/);
    // Dimming, colloquial, and sequencing verbs must count as complete actions.
    for (const token of [
      "زیاد",
      "کم",
      "بیشتر",
      "کمتر",
      "بالا",
      "پایین",
      "تنظیم",
      "شروع",
      "توقف",
      "بزار",
      "بزنش",
    ]) {
      assert.ok(
        orch.includes(`"${token}"`),
        `COMPLETE_COMMAND_ACTIONS must include ${token}`,
      );
    }
    // Partials are never handed to the guard: only the final transcript dispatches.
    assert.equal(orch.includes("commandGuard.evaluate(lastPartialTranscript"), false);
  });

  it("predicts commands from streaming partials and pre-warms the dispatch transport", async () => {
    const bridge = await readFile(
      new URL("../features/iot/hooks/useTinyAsrLiveBridge.ts", import.meta.url),
      "utf8",
    );
    assert.match(bridge, /primeVoicePrediction\(status\)/);
    assert.match(bridge, /const primeVoicePrediction = \(status: TinyAsrSimulationStatus\) => \{/);
    assert.match(bridge, /const prewarmVoiceDispatchTransport = \(\) => \{/);
    assert.match(bridge, /VOICE_PREDICTION_TTL_MS/);
    assert.match(bridge, /VOICE_PREWARM_MIN_INTERVAL_MS/);
    // Only a transport that is already in use is warmed; MQTT is never opened by voice.
    assert.match(bridge, /const client = mod\.getMqttClient\(\);/);
    assert.match(bridge, /if \(!client \|\| client\.connected\) \{\s*return;/);
    // Prediction runs against the recording sink, so it can never dispatch.
    assert.match(bridge, /executeVoiceCommand\(partial, createProbeSink\(\)\.probeContext/);
  });

  it("keeps the profile beam and full wake window for one-breath wake commands", async () => {
    const orch = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    assert.match(orch, /this\.maxWakeWindowMs = Math\.max\(1200L, maxWakeWindowMs\);/);
    assert.equal(orch.includes("Math.min(1600L, maxWakeWindowMs)"), false);
    assert.equal(/purpose == CapturePurpose\.AWAITING_CUSTOM_WAKE\s*\?\s*1\s*:\s*decodeBeam/.test(orch), false);
    assert.match(
      orch,
      /private void armFollowUpWindow\(long timestampNs\) \{\s*followUpDeadlineNs = timestampNs \+ \(wakeConfig\.commandWindowMs\(\) \* 1_000_000L\);\s*\}/,
    );
    assert.ok((orch.match(/armFollowUpWindow\(/g) ?? []).length >= 3);
    assert.match(orch, /wakeCaptureKeepsProfileBeamAndFullWakeWindowForOneBreathCommands/);
  });

  it("delivers proposals through the lightweight event without status payload bloat", async () => {
    const orchestrator = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    const bridge = await readFile(
      new URL("../features/iot/hooks/useTinyAsrLiveBridge.ts", import.meta.url),
      "utf8",
    );
    const types = await readFile(
      new URL("../lib/capacitor/tinyasr-simulation.ts", import.meta.url),
      "utf8",
    );
    assert.match(orchestrator, /recentProposals\(int maxEntries\)/);
    assert.match(manager, /private void emitLatestCommandProposal\(\)/);
    assert.match(manager, /VoiceCommandProposal p = controller\.latestProposedCommand\(\);/);
    assert.equal(manager.includes('obj.put("simulatedProposals"'), false);
    assert.equal(manager.includes("recentSimulatedProposals("), false);
    assert.match(manager, /obj\.put\("lastWakeLatencyMs", controller\.lastWakeLatencyMs\(\)\);/);
    assert.match(manager, /obj\.put\("lastCommandLatencyMs", controller\.lastCommandLatencyMs\(\)\);/);
    assert.match(manager, /obj\.put\("recentRejections", rejections\);/);
    assert.match(types, /lastWakeLatencyMs\?: number;/);
    assert.match(types, /wakeLatencySamples\?: number;/);
    assert.match(types, /commandLatencySamples\?: number;/);
    assert.match(orchestrator, /wakeLatencySamples\+\+/);
    assert.match(orchestrator, /commandLatencySamples\+\+/);
    assert.match(manager, /private JSObject buildStatusObject\(boolean includeStatic\)/);
    assert.match(types, /recentRejections\?: RejectedCommandInfo\[\]/);
    assert.equal(bridge.includes("status.simulatedProposals"), false);
  });

  it("replaces 1s UI polling with throttled Capacitor statusChanged events", async () => {
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    const tsBridge = await readFile(
      new URL("../lib/capacitor/tinyasr-simulation.ts", import.meta.url),
      "utf8",
    );
    const panel = await readFile(
      new URL(
        "../features/settings/components/android-section/VoiceCommandsAndroidSection.tsx",
        import.meta.url,
      ),
      "utf8",
    );
    assert.match(manager, /notifyListeners\("statusChanged"/);
    assert.match(tsBridge, /subscribeTinyAsrSimulationStatus/);
    assert.match(panel, /subscribeTinyAsrSimulationStatus/);
    assert.equal(panel.includes("setInterval("), false);
  });

  it("sends dynamic-only partial status and merges it in the TS layer", async () => {
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    const types = await readFile(
      new URL("../lib/capacitor/tinyasr-simulation.ts", import.meta.url),
      "utf8",
    );
    assert.match(manager, /buildStatusObject\(boolean includeStatic\)/);
    assert.match(manager, /obj\.put\("partial", !includeStatic\);/);
    assert.match(manager, /notifyListeners\("statusChanged", buildStatusObject\(!partial\), false\)/);
    assert.match(types, /partial\?: boolean;/);
    assert.match(types, /function mergePartialStatus/);
    assert.match(types, /incoming\.partial !== true/);
    assert.match(types, /partial: false \}/);
  });

  it("keeps baseline and accuracy diagnostics local and opt-in", async () => {
    const diagnostics = await readFile(
      new URL("../features/iot/hooks/useVoiceDiagnostics.ts", import.meta.url),
      "utf8",
    );
    const bridge = await readFile(
      new URL("../features/iot/hooks/useTinyAsrLiveBridge.ts", import.meta.url),
      "utf8",
    );
    const panel = await readFile(
      new URL(
        "../features/settings/components/android-section/VoiceCommandsAndroidSection.tsx",
        import.meta.url,
      ),
      "utf8",
    );
    assert.match(diagnostics, /const OPT_IN_KEY = "hc_voice_diagnostics_opt_in"/);
    assert.match(diagnostics, /const MAX_SAMPLES = 30;/);
    assert.match(diagnostics, /if \(!current\.optIn\)/);
    assert.match(diagnostics, /export function startVoiceBaseline/);
    assert.equal(diagnostics.includes("fetch("), false);
    assert.equal(diagnostics.includes("setInterval("), false);
    assert.match(bridge, /recordVoiceDiagnosticsStatus\(status\)/);
    assert.match(bridge, /recordVoiceAccuracySample\(record\.commandText/);
    assert.match(panel, /useVoiceDiagnostics\(\)/);
    assert.match(panel, /شروع اندازه‌گیری/);
  });

  it("adds EOU-assisted and noise-resistant endpoints plus warm VAD standby reset", async () => {
    const orch = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    const vad = await readFile(
      new URL("../scripts/native/silero-vad-rust.mjs", import.meta.url),
      "utf8",
    );
    assert.match(orch, /COMMAND_ACTION_STABLE_ENDPOINT_MS = 550L;/);
    assert.match(orch, /COMMAND_UTTERANCE_STABLE_ENDPOINT_MS = 950L;/);
    assert.match(orch, /COMMAND_EOU_ACTION_THRESHOLD = 0\.28d;/);
    assert.match(orch, /COMMAND_EOU_UTTERANCE_THRESHOLD = 0\.35d;/);
    assert.match(orch, /standaloneVad\.softResetForStandby\(\);/);
    assert.match(vad, /public synchronized void softResetForStandby\(\)/);
    // Temporal Persian commands must not be hard-rejected as questions in Kotlin.
    assert.equal(orch.includes('"چطور", "چند", "مگه"'), false);
  });

  it("preserves the Rust join flag when reconstructing TinyASR transcripts", async () => {
    const engine = await readFile(
      new URL("../scripts/native/tinyasr-engine.mjs", import.meta.url),
      "utf8",
    );
    assert.match(engine, /private final boolean join;/);
    assert.match(engine, /Boolean\.TRUE\.equals\(wordObj\.get\("join"\)\)/);
    assert.match(engine, /if \(sb\.length\(\) > 0 && !word\.join\(\)\)/);
  });

  it("guards frozen WebViews with a proposal ACK watchdog and pauses status floods", async () => {
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    const tsBridge = await readFile(
      new URL("../lib/capacitor/tinyasr-simulation.ts", import.meta.url),
      "utf8",
    );
    const bridge = await readFile(
      new URL("../features/iot/hooks/useTinyAsrLiveBridge.ts", import.meta.url),
      "utf8",
    );
    const gateway = await readFile(
      new URL("../features/iot/services/deviceGatewayAdapter.ts", import.meta.url),
      "utf8",
    );
    assert.match(manager, /scheduleProposalFallbackWatchdog\(proposal\)/);
    assert.match(manager, /public void ackCommandProposal\(PluginCall call\)/);
    assert.match(manager, /protected void handleOnPause\(\)/);
    assert.match(manager, /protected void handleOnResume\(\)/);
    assert.match(manager, /if \(!hostVisible\)\s*\{\s*return;\s*\}/);
    assert.match(manager, /private void onControllerProposal\(VoiceCommandProposal proposal\)/);
    assert.match(tsBridge, /export async function ackTinyAsrCommandProposal/);
    assert.match(bridge, /void ackTinyAsrCommandProposal\(key\)\.catch/);
    assert.match(gateway, /const VOICE_MQTT_WAIT_TIMEOUT_MS = 800;/);
    assert.match(gateway, /origin === "voice" \? VOICE_MQTT_WAIT_TIMEOUT_MS : undefined/);
  });
});
