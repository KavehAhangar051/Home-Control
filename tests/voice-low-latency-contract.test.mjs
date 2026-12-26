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
    assert.match(vad, /energyGateSkipsSilentChunksAndForceFeedsPeriodically/);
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
    assert.equal(orch.includes("commandGuard.evaluate(lastPartialTranscript"), false);
  });

  it("keeps the profile beam and full wake window for one-breath wake commands", async () => {
    const orch = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    assert.match(orch, /this\.maxWakeWindowMs = Math\.max\(1200L, maxWakeWindowMs\);/);
    assert.equal(orch.includes("Math.min(1600L, maxWakeWindowMs)"), false);
    assert.equal(/purpose == CapturePurpose\.AWAITING_CUSTOM_WAKE\s*\?\s*1\s*:\s*decodeBeam/.test(orch), false);
    assert.equal(
      (orch.match(/followUpDeadlineNs = timestampNs \+ \(wakeConfig\.commandWindowMs\(\) \* 1_000_000L\);/g) ?? []).length,
      2,
    );
    assert.match(orch, /wakeCaptureKeepsProfileBeamAndFullWakeWindowForOneBreathCommands/);
  });

  it("bounds status proposal history and reads only the latest proposal for events", async () => {
    const orchestrator = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    assert.match(orchestrator, /recentProposals\(int maxEntries\)/);
    assert.match(manager, /recentSimulatedProposals\(maxStatusProposals\)/);
    assert.match(manager, /final int maxStatusProposals = 16;/);
    assert.match(manager, /VoiceCommandProposal p = controller\.latestProposedCommand\(\);/);
    assert.equal(manager.includes("List<VoiceCommandProposal> list = controller.simulatedProposals();\n        for (int i = 0; i < list.size(); i++) {\n            VoiceCommandProposal p"), false);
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
});
