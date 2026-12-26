import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executeVoiceCommand } from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import {
  extractOrderedSemanticTokens,
  extractVoiceStateIntent,
} from "../features/iot/utils/voiceIntentMatching.ts";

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
