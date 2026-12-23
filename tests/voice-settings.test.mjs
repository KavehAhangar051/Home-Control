import assert from "node:assert/strict";
import { test } from "node:test";
import { validateVoiceCommandPhrase } from "../features/iot/utils/voiceIntentMatching.ts";

const savedCommands = [
  { id: "one", phrase: "نور کم یکی", matchingMode: "exact" },
  { id: "two", phrase: "حالت شب", matchingMode: "semantic" },
];

test("new voice commands reject equivalent spellings across matching modes", () => {
  for (const phrase of ["حالت شب", "  حالت   شب  ", "حالت‌ شب", "حالت‌شب", "نُور كم يكي!"]) {
    assert.equal(validateVoiceCommandPhrase(phrase, savedCommands, null), "duplicate", phrase);
  }
  assert.equal(
    validateVoiceCommandPhrase("Night 2", [{ id: "n", phrase: "NIGHT ۲" }], null),
    "duplicate",
  );
});

test("voice command edits exclude only the current id and never use fuzzy matching", () => {
  assert.equal(validateVoiceCommandPhrase("حالت شب", savedCommands, "two"), null);
  assert.equal(validateVoiceCommandPhrase("حالت‌شب", savedCommands, "one"), "duplicate");
  assert.equal(validateVoiceCommandPhrase("حالت شبانه", savedCommands, null), null);
  assert.equal(validateVoiceCommandPhrase("خانه", [{ id: "h", phrase: "خونه" }], null), null);
  assert.equal(validateVoiceCommandPhrase(" ‌  ! ", savedCommands, null), "empty");
});
