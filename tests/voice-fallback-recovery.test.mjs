import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  executeVoiceCommand,
  executeVoiceCommandFromCandidates,
  matchWakeWord,
} from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { buildSpeechRecognitionAlternatives } from "../features/iot/hooks/voiceRecognitionHelpers.ts";
import {
  areVoiceWordsEquivalent,
  buildConsonantSkeleton,
  foldPersianPhoneticFallback,
  splitGluedPersianTokens,
} from "../features/iot/utils/voiceIntentMatching.ts";
import { prepareClosedVoiceDispatch } from "../scripts/native/closed-voice-dispatch.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";

describe("Offline Persian voice fallback recovery & matching layer", () => {
  it("recovers Persian homophones, consonant skeletons, and glued tokens while respecting exact mode", () => {
    assert.equal(foldPersianPhoneticFallback("چراغ غرفه"), "چراق قرفه");
    assert.equal(buildConsonantSkeleton("پروژکتور"), buildConsonantSkeleton("پرژکتور"));
    assert.equal(splitGluedPersianTokens("چراغروشن"), "چراغ روشن");
    assert.equal(splitGluedPersianTokens("لامپخاموش"), "لامپ خاموش");

    assert.equal(areVoiceWordsEquivalent("پرژکتور", "پروژکتور"), true);
    assert.equal(areVoiceWordsEquivalent("چراغ", "چراق"), true);
    assert.equal(areVoiceWordsEquivalent("پرژکتور", "پروژکتور", { exact: true }), false);
  });

  it("recovers broken/garbled Persian segment, group, and custom command transcripts", () => {
    const calls = [];
    const segments = [
      { pin: "12", title: "پروژکتور حیاط", type: "output", group: "حیاط" },
      { pin: "14", title: "چراغ آشپزخانه", type: "output", group: "آشپزخانه" },
      { pin: "34", title: "سنسور دما", type: "analog_input", group: "آشپزخانه" },
    ];

    const segResult = executeVoiceCommand("پرژکتور هیات روشن کن", {
      segments,
      safeGroupNames: ["حیاط"],
      handleSetPinState: (pin, state) => {
        calls.push({ pin, state });

        return true;
      },
      handleBatchPinState: () => true,
      showToast: () => {},
    });
    assert.equal(segResult.matched, true);
    assert.deepEqual(calls, [{ pin: "12", state: true }]);

    const gluedResult = executeVoiceCommand("چراغاشپزخانهخاموش", {
      segments,
      safeGroupNames: ["حیاط"],
      handleSetPinState: (pin, state) => {
        calls.push({ pin, state });

        return true;
      },
      handleBatchPinState: () => true,
      showToast: () => {},
    });
    assert.equal(gluedResult.matched, true);
    assert.deepEqual(calls[1], { pin: "14", state: false });

    const customBatch = [];
    const customResult = executeVoiceCommand("حالت سينمايي", {
      segments,
      voiceCommands: [
        {
          phrase: "حالت سینمایی",
          actions: [{ targetPin: "12", actionOn: false }],
        },
      ],
      handleSetPinState: () => true,
      handleBatchPinState: (actions) => {
        customBatch.push(...actions);

        return true;
      },
      showToast: () => {},
    });
    assert.equal(customResult.matched, true);
    assert.equal(customResult.kind, "custom");
    assert.deepEqual(customBatch, [{ targetPin: "12", actionOn: false }]);
  });

  it("blocks ambiguous broken transcripts, respects exact mode, and preserves conversation/read-only guards", () => {
    const calls = [];
    const ambiguousSegments = [
      { pin: "12", title: "لامپ اتاق خواب", type: "output", group: "اتاق" },
      { pin: "13", title: "لامپ اتاق کار", type: "output", group: "اتاق" },
      { pin: "34", title: "سنسور نور", type: "analog_input", group: "اتاق" },
    ];

    const ambiguousResult = executeVoiceCommand("لامپ اتاق روشن", {
      segments: ambiguousSegments,
      handleSetPinState: (pin, state) => {
        calls.push({ pin, state });

        return true;
      },
      handleBatchPinState: () => true,
      showToast: () => {},
    });
    assert.equal(ambiguousResult.matched, false);
    assert.equal(calls.length, 0);

    const readOnlyResult = executeVoiceCommand("سنسور نور روشن کن", {
      segments: ambiguousSegments,
      handleSetPinState: (pin, state) => {
        calls.push({ pin, state });

        return true;
      },
      handleBatchPinState: () => true,
      showToast: () => {},
    });
    assert.equal(readOnlyResult.matched, false);
    assert.equal(calls.length, 0);

    const exactRejected = executeVoiceCommand("پرژکتور روشن", {
      segments: ambiguousSegments,
      voiceCommands: [
        {
          phrase: "پروژکتور روشن",
          matchingMode: "exact",
          actions: [{ targetPin: "12", actionOn: true }],
        },
      ],
      handleSetPinState: (pin, state) => {
        calls.push({ pin, state });

        return true;
      },
      handleBatchPinState: () => true,
      showToast: () => {},
    });
    assert.equal(exactRejected.matched, false);
    assert.equal(calls.length, 0);

    const alternatives = buildSpeechRecognitionAlternatives({
      results: {
        length: 1,
        0: {
          isFinal: true,
          0: { transcript: "چراغروشن" },
        },
      },
    });
    assert.deepEqual(alternatives, ["چراغروشن", "چراغ روشن"]);

    const wake = matchWakeWord("هیخونه چراغ روشن", "هی خانه");
    assert.equal(wake.matched, true);
    assert.equal(wake.remainder, "چراغ روشن");

    const spacedColloquialWake = matchWakeWord("هی خونه چراغ روشن", "هی خانه");
    assert.equal(spacedColloquialWake.matched, true);
    assert.equal(spacedColloquialWake.remainder, "چراغ روشن");

    const multiResult = executeVoiceCommandFromCandidates(["نویز نامفهوم", "چراغ آشپزخانه روشن"], {
      segments: [{ pin: "15", title: "چراغ آشپزخانه", type: "output", group: "خانه" }],
      handleSetPinState: (pin, state) => {
        calls.push({ pin, state });

        return true;
      },
      handleBatchPinState: () => true,
      showToast: () => {},
    });
    assert.equal(multiResult.matched, true);
    assert.deepEqual(calls, [{ pin: "15", state: true }]);
  });

  it("generates native Kotlin VoiceAudioDsp and Java ClosedVoiceDispatch with fallback recovery", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "voice-fallback-native-"));
    try {
      await prepareKotlinVoiceEngine(tmpDir, "com.example.testvoice");
      await prepareClosedVoiceDispatch(tmpDir, "com.example.testvoice");

      const dspCode = await readFile(path.join(tmpDir, "VoiceAudioDsp.kt"), "utf8");
      const dispatchCode = await readFile(path.join(tmpDir, "ClosedVoiceDispatch.java"), "utf8");

      assert.match(dspCode, /fun splitGluedPersianTokens\(/);
      assert.match(dspCode, /fun buildConsonantSkeleton\(/);
      assert.match(dispatchCode, /FALLBACK_AMBIGUITY_MARGIN/);
      assert.match(dispatchCode, /resolveFallbackPayload\(/);
      assert.match(dispatchCode, /recordAlwaysOnClosedActionSendMs\(/);
      assert.match(dispatchCode, /static synchronized void prewarm\(Context context\)/);
      assert.match(dispatchCode, /dispatchSocket\.attachPayload\(payload, dispatchStartedAtMs\)/);
      assert.match(dispatchCode, /states\.isNull\(pinKey\)/);
      assert.match(dispatchCode, /awaitingDispatchState/);
      assert.match(dispatchCode, /requestDispatchState\(\)/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
