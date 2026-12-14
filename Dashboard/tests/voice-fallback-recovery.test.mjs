import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  executeVoiceCommand,
  executeVoiceCommandFromCandidates,
} from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import {
  buildSpeechRecognitionCandidateList,
  extractCommandAfterWakeWord,
} from "../features/iot/hooks/voiceRecognitionHelpers.ts";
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
      { id: "seg-1", pin: "12", title: "پروژکتور حیاط", type: "output", group: "حیاط" },
      { id: "seg-2", pin: "14", title: "چراغ آشپزخانه", type: "output", group: "آشپزخانه" },
      { id: "seg-3", pin: "34", title: "سنسور دما", type: "analog_input", group: "آشپزخانه" },
    ];

    const segResult = executeVoiceCommand("پرژکتور هیات روشن کن", {
      segments,
      safeGroupNames: ["حیاط"],
      onSetPinState: (pin, state) => calls.push({ pin, state }),
    });
    assert.equal(segResult.matched, true);
    assert.deepEqual(calls, [{ pin: "12", state: true }]);

    const gluedResult = executeVoiceCommand("چراغاشپزخانهخاموش", {
      segments,
      safeGroupNames: ["حیاط"],
      onSetPinState: (pin, state) => calls.push({ pin, state }),
    });
    assert.equal(gluedResult.matched, true);
    assert.deepEqual(calls[1], { pin: "14", state: false });

    const customCalls = [];
    const customResult = executeVoiceCommand("حالت سينمايي", {
      segments,
      voiceCommands: [
        {
          id: "cmd-1",
          phrase: "حالت سینمایی",
          actions: [{ targetPin: "12", actionOn: false }],
        },
      ],
      onSetPinState: (pin, state) => customCalls.push({ pin, state }),
    });
    assert.equal(customResult.matched, true);
    assert.equal(customResult.matchedType, "custom");
    assert.deepEqual(customCalls, [{ pin: "12", state: false }]);
  });

  it("blocks ambiguous broken transcripts and preserves human/conversation/read-only guards", () => {
    const calls = [];
    const ambiguousSegments = [
      { id: "s1", pin: "12", title: "لامپ اتاق خواب", type: "output", group: "اتاق" },
      { id: "s2", pin: "13", title: "لامپ اتاق کار", type: "output", group: "اتاق" },
      { id: "s3", pin: "34", title: "سنسور نور", type: "analog_input", group: "اتاق" },
    ];

    const ambiguousResult = executeVoiceCommand("لامپ اتاق روشن", {
      segments: ambiguousSegments,
      onSetPinState: (pin, state) => calls.push({ pin, state }),
    });
    assert.equal(ambiguousResult.matched, false);
    assert.equal(calls.length, 0);

    const readOnlyResult = executeVoiceCommand("سنسور نور روشن کن", {
      segments: ambiguousSegments,
      onSetPinState: (pin, state) => calls.push({ pin, state }),
    });
    assert.equal(readOnlyResult.matched, false);
    assert.equal(calls.length, 0);

    const candidates = buildSpeechRecognitionCandidateList({
      results: {
        length: 1,
        0: {
          isFinal: true,
          length: 1,
          0: { transcript: "چراغروشن" },
        },
      },
    });
    assert.deepEqual(candidates, ["چراغروشن", "چراغ روشن"]);

    assert.equal(extractCommandAfterWakeWord("هیخونه چراغ روشن", "هی خانه"), "چراغ روشن");

    const multiResult = executeVoiceCommandFromCandidates(["نویز نامفهوم", "چراغ آشپزخانه روشن"], {
      segments: [{ id: "s4", pin: "15", title: "چراغ آشپزخانه", type: "output", group: "خانه" }],
      onSetPinState: (pin, state) => calls.push({ pin, state }),
    });
    assert.equal(multiResult.matched, true);
    assert.deepEqual(calls, [{ pin: "15", state: true }]);
  });

  it("generates native Kotlin VoiceAudioDsp and ClosedVoiceDispatch with fallback recovery and ambiguity guard", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "voice-fallback-native-"));
    try {
      await prepareKotlinVoiceEngine(tmpDir, "com.example.testvoice");
      await prepareClosedVoiceDispatch(tmpDir, "com.example.testvoice");

      const dspCode = await readFile(path.join(tmpDir, "VoiceAudioDsp.kt"), "utf8");
      const dispatchCode = await readFile(path.join(tmpDir, "ClosedVoiceDispatch.kt"), "utf8");

      assert.match(dspCode, /fun splitGluedPersianTokens\(/);
      assert.match(dspCode, /fun buildConsonantSkeleton\(/);
      assert.match(dispatchCode, /FALLBACK_AMBIGUITY_MARGIN/);
      assert.match(dispatchCode, /fun fallbackKey\(/);
      assert.match(dispatchCode, /fun skeletonScore\(/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
