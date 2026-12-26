import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { prepareWakeWord, prepareWakeWordUnitTests } from "../scripts/native/wake-word.mjs";

async function generateSources() {
  const root = await mkdtemp(path.join(os.tmpdir(), "wake-word-contract-"));
  const srcDir = path.join(root, "src");
  const testDir = path.join(root, "nested", "app", "src", "test", "java", "com", "homecontrol", "dashboard");
  await prepareWakeWord(srcDir, "com.homecontrol.dashboard");
  await prepareWakeWordUnitTests(testDir, "com.homecontrol.dashboard");
  const files = new Map();

  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }

  const unitTest = await readFile(path.join(testDir, "WakeWordTest.java"), "utf8");

  return { root, files, unitTest };
}

describe("Phase 2: pluggable wake-word contract", () => {
  it("voice-wakeword-default-on: default is enabled and phrase is defined only in WakeWordConfig", async () => {
    const { root, files } = await generateSources();

    try {
      const config = files.get("WakeWordConfig.java");
      assert.match(config, /DEFAULT_ENABLED\s*=\s*true;/);
      assert.match(config, /DEFAULT_PHRASE\s*=\s*"هی خانه";/);

      for (const [name, content] of files.entries()) {
        if (name !== "WakeWordConfig.java") {
          assert.equal(content.includes("هی خانه"), false, `${name} must not hardcode default phrase`);
        }
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("voice-wakeword-shared-pcm-source: zero AudioRecord, SpeechRecognizer, or hardware dispatch", async () => {
    const { root, files } = await generateSources();

    try {
      for (const [name, content] of files.entries()) {
        assert.equal(/new\s+AudioRecord\s*\(/.test(content), false, `${name} must not open AudioRecord`);
        assert.equal(content.includes("SpeechRecognizer"), false, `${name} must not use SpeechRecognizer`);
        assert.equal(content.includes("MediaRecorder"), false, `${name} must not use MediaRecorder`);
        assert.equal(content.includes("WebSocket"), false, `${name} must not dispatch over WebSocket`);
        assert.equal(content.includes("Mqtt"), false, `${name} must not dispatch over MQTT`);
        assert.equal(content.includes("Bluetooth"), false, `${name} must not dispatch over BLE`);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("voice-wakeword-two-tier-routing: supports disabled, dedicated KWS, and custom-phrase ASR modes", async () => {
    const { root, files } = await generateSources();

    try {
      const selector = files.get("WakeWordModeSelector.java");
      assert.match(selector, /WakeWordMode\.DISABLED/);
      assert.match(selector, /WakeWordMode\.DEDICATED_KWS/);
      assert.match(selector, /WakeWordMode\.CUSTOM_PHRASE_VAD_GATED_ASR/);
      assert.match(selector, /higherStandbyPowerExpected|new WakeWordModeSelection/);
      const detector = files.get("HybridWakeWordDetector.java");
      assert.match(detector, /isDebounced\(/);
      assert.match(detector, /evaluateTranscript\(/);
      assert.match(detector, /processFrame\(/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("minSdk 24 safety: avoids API 30+/33+ stdlib calls in generated WakeWord classes", async () => {
    const { root, files, unitTest } = await generateSources();

    try {
      const all = [...files.values(), unitTest];

      for (const content of all) {
        assert.equal(content.includes(".isBlank("), false);
        assert.equal(content.includes("List.of("), false);
        assert.equal(content.includes("Map.of("), false);
        assert.equal(content.includes("requireNonNullElse("), false);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("generates nested JUnit test file with all required WakeWord test methods", async () => {
    const { root, unitTest } = await generateSources();

    try {
      const requiredTests = [
        "defaultsAreEnabledWithDefaultPhrase",
        "validatePhraseRejectsEmptyTooShortAndTooLongAndWarnsShort",
        "matcherHandlesArbitraryUserPhrases",
        "matcherNormalizesArabicCharsZwnjDiacriticsAndColloquialFold",
        "matcherRejectsMidSentenceConversationAndShortFalsePositives",
        "matcherAcceptsMinorPrefixTypoWithinTolerance",
        "matcherToleratesOneMergedOrSplitToken",
        "modeSelectorRoutesDisabledDedicatedAndCustomModes",
        "hybridDetectorUsesDedicatedBackendAndDebounces",
        "hybridDetectorEvaluatesCustomPhraseTranscriptAndClampsPreRoll",
        "hybridDetectorRespectsModeIsolation",
      ];

      for (const testName of requiredTests) {
        assert.match(unitTest, new RegExp(`public void ${testName}\\(\\)`));
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("applies Persian colloquial folding after reconstructing split and merged tokens", async () => {
    const { root, files, unitTest } = await generateSources();

    try {
      const matcher = files.get("PersianWakePhraseMatcher.java");
      assert.ok(matcher.includes("transcriptTokens.get(offset + tokenIndex).normalized\n                                + transcriptTokens.get(offset + tokenIndex + 1).normalized"));
      assert.ok(matcher.includes("phraseTokens.get(phraseIndex).normalized\n                                + phraseTokens.get(phraseIndex + 1).normalized"));
      assert.ok(unitTest.includes("public void matcherToleratesOneMergedOrSplitToken()"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("prepare-android registers wake-word source and unit-test generators", async () => {
    const prepareScript = await readFile(
      new URL("../scripts/prepare-android.mjs", import.meta.url),
      "utf8",
    );

    assert.match(prepareScript, /prepareWakeWord\(/);
    assert.match(prepareScript, /prepareWakeWordUnitTests\(/);
  });
});
