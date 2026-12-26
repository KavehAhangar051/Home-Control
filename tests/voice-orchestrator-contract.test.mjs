import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  prepareVoiceOrchestrator,
  prepareVoiceOrchestratorUnitTests,
} from "../scripts/native/voice-orchestrator.mjs";

async function generateSources() {
  const root = await mkdtemp(path.join(os.tmpdir(), "voice-orchestrator-"));
  const srcDir = path.join(root, "src");
  const testDir = path.join(root, "nested", "app", "src", "test", "java", "com", "homecontrol", "dashboard");
  await prepareVoiceOrchestrator(srcDir, "com.homecontrol.dashboard");
  await prepareVoiceOrchestratorUnitTests(testDir, "com.homecontrol.dashboard");
  const files = new Map();

  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }

  const unitTest = await readFile(path.join(testDir, "AlwaysOnOrchestratorTest.java"), "utf8");

  return { root, files, unitTest };
}

describe("Phase 5: Always-on orchestrator and FakeCommandSink contract", () => {
  it("voice-no-live-dispatch-before-safety-gate: enforces simulated-only sink and zero transport calls", async () => {
    const { root, files } = await generateSources();

    try {
      const orch = files.get("AlwaysOnOrchestrator.java");
      assert.match(orch, /commandSink\.isSimulatedOnly\(\)/);

      for (const [name, content] of files.entries()) {
        assert.equal(/new\s+AudioRecord\s*\(/.test(content), false, `${name} must not open AudioRecord`);
        assert.equal(content.includes("WebSocket"), false, `${name} must not dispatch over WebSocket`);
        assert.equal(content.includes("Mqtt"), false, `${name} must not dispatch over MQTT`);
        assert.equal(content.includes("Bluetooth"), false, `${name} must not dispatch over BLE`);
        assert.equal(content.toLowerCase().includes("vosk"), false, `${name} must not reference Vosk`);
        assert.equal(content.toLowerCase().includes("sherpa"), false, `${name} must not reference Sherpa`);
        assert.equal(content.includes("org.json"), false, `${name} must not use org.json`);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("uses verified PreRollRingBuffer add and copyFromAfterSequence(long, List) signatures", async () => {
    const { root, files } = await generateSources();

    try {
      const orch = files.get("AlwaysOnOrchestrator.java");
      assert.match(orch, /preRollRing\.add\(frame\)/);
      assert.match(orch, /preRollRing\.copyFromAfterSequence\([^,]+,\s*preRoll\)/);
      assert.match(orch, /preRollRing\.clear\(\)/);
      assert.equal(orch.includes("preRollRing.push("), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("enforces exclusive VAD handoff, resetState on return, and final-only validation", async () => {
    const { root, files } = await generateSources();

    try {
      const orch = files.get("AlwaysOnOrchestrator.java");
      assert.match(orch, /vadHandoff\.recordStandbyFrame/);
      assert.match(orch, /vadHandoff\.handoffToSession/);
      assert.match(orch, /vadHandoff\.assertSessionOwner/);
      assert.match(orch, /standaloneVad\.resetState\(\)/);
      assert.match(orch, /finalSnap\.finalTranscript\(\)/);
      assert.equal(orch.includes("commandGuard.evaluate(lastPartialTranscript"), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("covers all 10 orchestrator JUnit tests and registers in prepare-android.mjs", async () => {
    const { root, unitTest } = await generateSources();

    try {
      for (const testName of [
        "dedicatedKwsWakeOnlyNeverDispatchesAndArmsFollowUp",
        "dedicatedKwsWakePlusPauseThenCommandDispatchesToFakeSink",
        "dedicatedKwsWakeAndCommandInOneBreathStripsWakePrefix",
        "customPhraseWakePlusCommandInOneBreathWorksForArbitraryPhrase",
        "customPhraseTvConversationNeverDispatches",
        "customPhrasePartialTranscriptNeverDispatches",
        "guardRejectsNegationQuestionConditionalNarrativeAndCooldown",
        "wakeWordDisabledRunsContinuousTinyAsrWithoutStandaloneVad",
        "standaloneVadFailureTransitionsToErrorFailClosed",
        "pauseResumeAndStopCancelSessionAndPreventConcurrentVad",
      ]) {
        assert.match(unitTest, new RegExp(`public void ${testName}\\(\\)`));
      }
      assert.ok(unitTest.includes("private static AudioFrame frame(long seq, float sample)"));
      assert.ok(unitTest.includes("h.orchestrator.processFrame(frame(2L, 0.5f));"));

    } finally {
      await rm(root, { recursive: true, force: true });
    }

    const prepareScript = await readFile(
      new URL("../scripts/prepare-android.mjs", import.meta.url),
      "utf8",
    );

    assert.match(prepareScript, /prepareVoiceOrchestrator\(/);
    assert.match(prepareScript, /prepareVoiceOrchestratorUnitTests\(/);
  });
});
