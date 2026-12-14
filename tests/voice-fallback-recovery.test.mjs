import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  executeVoiceCommand,
  executeVoiceCommandFromCandidates,
} from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { createVoiceRecognitionSession } from "../features/iot/hooks/voiceRecognitionHelpers.ts";
import {
  extractBestVoiceCommandCandidate,
  normalizePersianAsrConfusion,
} from "../features/iot/utils/voiceIntentMatching.ts";
import { prepareClosedVoiceDispatch } from "../scripts/native/closed-voice-dispatch.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";

describe("Persian Voice Fallback Recovery & N-Best Candidate Selection", () => {
  it("normalizes common Persian offline ASR acoustic confusions cleanly", () => {
    assert.equal(normalizePersianAsrConfusion("لامب آشپزخونه"), "لامب اشبزخانه");
    assert.equal(normalizePersianAsrConfusion("چراق اتاغ خواب"), "چراق اتاق خواب");
    assert.equal(normalizePersianAsrConfusion("برده بذیرایی خامش کن"), "برده بزیرایی خاموش کن");
    assert.equal(normalizePersianAsrConfusion("اش پر خانه روشن"), "اشبزخانه روشن");
  });

  it("prioritizes actionable command hypotheses over fragmented or [unk] N-best candidates", () => {
    assert.equal(
      extractBestVoiceCommandCandidate([
        "لامپ اش [unk]",
        "چرا لامپ روشنه",
        "لامپ آشپزخانه را روشن کن",
      ]),
      "لامپ آشپزخانه را روشن کن",
    );

    assert.equal(
      extractBestVoiceCommandCandidate(["لامب اشپرخانه خامش کن", "اش پر خانه"]),
      "لامب اشپرخانه خامش کن",
    );
  });

  it("recovers misheard Persian segment and group commands via ASR confusion fallback pass", () => {
    const singleCalls = [];
    const batchCalls = [];
    const toasts = [];

    const context = {
      voiceCommands: [
        {
          phrase: "پرده پذیرایی بسته شود",
          matchingMode: "semantic",
          actions: [{ targetPin: "21", actionOn: false }],
        },
      ],
      macros: [],
      segments: [
        { id: "s1", pin: "16", title: "لامپ آشپزخانه", type: "relay", group: "آشپزخانه" },
        { id: "s2", pin: "17", title: "چراغ اتاق", type: "relay", group: "اتاق" },
        { id: "s3", pin: "21", title: "پرده پذیرایی", type: "relay", group: "پذیرایی" },
      ],
      safeGroupNames: ["آشپزخانه", "اتاق"],
      handleSetPinState: (pin, state) => {
        singleCalls.push({ pin, state });
        return true;
      },
      handleBatchPinState: (actions) => {
        batchCalls.push(actions);
        return true;
      },
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    };

    const misheardLamp = executeVoiceCommand("لامب اشپرخانه را روشن کن", context);
    assert.equal(misheardLamp.matched, true);
    assert.equal(misheardLamp.kind, "segment");
    assert.deepEqual(singleCalls[0], { pin: "16", state: true });

    const misheardLight = executeVoiceCommand("چراق اتاغ خامش کن", context);
    assert.equal(misheardLight.matched, true);
    assert.equal(misheardLight.kind, "segment");
    assert.deepEqual(singleCalls[1], { pin: "17", state: false });

    const misheardCustom = executeVoiceCommand("برده بزیرایی خامش کن", context);
    assert.equal(misheardCustom.matched, true);
    assert.equal(misheardCustom.kind, "custom");
    assert.deepEqual(batchCalls[0], [{ targetPin: "21", actionOn: false }]);

    // Negation and status questions remain strictly blocked even in fallback mode
    const negated = executeVoiceCommand("لامب اشپرخانه را روشن نکن", context, {
      mode: "conversational",
    });
    assert.equal(negated.matched, false);
    assert.equal(singleCalls.length, 2);
  });

  it("rescues misheard #1 transcript through N-best alternatives in executeVoiceCommandFromCandidates and Web Speech session", () => {
    const calls = [];
    const result = executeVoiceCommandFromCandidates(
      ["لامپ اش", "لامب اشپرخانه خامش کن"],
      {
        voiceCommands: [],
        macros: [],
        segments: [{ pin: "16", title: "لامپ آشپزخانه", type: "relay" }],
        handleSetPinState: (pin, state) => {
          calls.push({ pin, state });
          return true;
        },
        handleBatchPinState: () => true,
        showToast: () => {},
      },
    );

    assert.equal(result.matched, true);
    assert.deepEqual(calls, [{ pin: "16", state: false }]);

    let fakeInstance = null;
    let completedText = "";
    let completedAlts = [];

    const session = createVoiceRecognitionSession({
      createRecognition: () => {
        fakeInstance = {
          lang: "",
          continuous: false,
          interimResults: false,
          maxAlternatives: 1,
          onresult: null,
          onerror: null,
          onend: null,
          start: () => {},
          stop: () => {},
          abort: () => {},
        };
        return fakeInstance;
      },
      setIsListening: () => {},
      setTranscript: () => {},
      showToast: () => {},
    });

    session.init();
    assert.equal(fakeInstance.maxAlternatives, 5);

    session.start((text, alternatives) => {
      completedText = text;
      completedAlts = alternatives ?? [];
    });

    fakeInstance.onresult({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          length: 2,
          0: { transcript: "لامب اشپرخانه روشن کن" },
          1: { transcript: "لامپ آشپزخانه روشن کن" },
        },
      },
    });
    fakeInstance.onend();

    assert.equal(completedText, "لامب اشپرخانه روشن کن");
    assert.deepEqual(completedAlts, [
      "لامب اشپرخانه روشن کن",
      "لامپ آشپزخانه روشن کن",
    ]);
  });

  it("synchronizes Kotlin VoiceAudioDsp and ClosedVoiceDispatch with ASR confusion fallback recovery", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "voice-fallback-native-"));
    try {
      await prepareKotlinVoiceEngine(tmpDir, "com.example.testvoice");
      await prepareClosedVoiceDispatch(tmpDir, "com.example.testvoice");

      const dspCode = await readFile(path.join(tmpDir, "VoiceAudioDsp.kt"), "utf8");
      const pluginCode = await readFile(path.join(tmpDir, "KotlinVoicePlugin.kt"), "utf8");
      const closedDispatchCode = await readFile(
        path.join(tmpDir, "ClosedVoiceDispatch.kt"),
        "utf8",
      );

      assert.match(dspCode, /fun normalizePersianAsrConfusion\(/);
      assert.match(dspCode, /fun extractBestVoiceCommandCandidate\(/);
      assert.match(dspCode, /'\\u067e' -> sb\.append\('\\u0628'\)/);
      assert.match(pluginCode, /fun getSpeakerVerificationState\(/);
      assert.match(pluginCode, /fun prewarmGrammar\(/);
      assert.match(closedDispatchCode, /VoiceAudioDsp\.extractBestVoiceCommandCandidate\(/);
      assert.match(closedDispatchCode, /VoiceAudioDsp\.normalizePersianAsrConfusion\(/);
      assert.match(closedDispatchCode, /resolvePlan\(ordered, cfg, true\)/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
