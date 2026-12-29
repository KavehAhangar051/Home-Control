import assert from "node:assert/strict";
import test from "node:test";
import type { VoiceCommand } from "@/features/iot/hooks/store/types";
import { isWakeOnlyText, matchVoiceText } from "./matcher";
import { normalizeVoiceIntent, normalizeVoiceText } from "./normalize";

const sampleCommands: VoiceCommand[] = [
  {
    id: "cmd-on",
    phrase: "لامپ آشپزخانه روشن بشه",
    matchingMode: "semantic",
    actions: [{ actionKind: "segment", targetPin: "gpio_4", actionOn: true }],
  },
  {
    id: "cmd-off",
    phrase: "لامپ آشپزخانه خاموش بشه",
    matchingMode: "semantic",
    actions: [{ actionKind: "segment", targetPin: "gpio_4", actionOn: false }],
  },
  {
    id: "cmd-exact",
    phrase: "تست دقیق",
    matchingMode: "exact",
    actions: [{ actionKind: "segment", targetPin: "gpio_5", actionOn: true }],
  },
];

test("normalizes repeated words and colloquial forms", () => {
  assert.equal(normalizeVoiceText("لامپ آشپزخونه روشن روشن"), "لامپ اشپزخانه روشن");
  assert.equal(normalizeVoiceIntent("لامپ آشپزخانه را روشن بشود"), "لامپ اشپزخانه روشن");
});

test("detects wake-only phrase", () => {
  assert.equal(isWakeOnlyText("هی خانه"), true);
  assert.equal(isWakeOnlyText("هی خانه لامپ آشپزخانه روشن"), false);
});

test("matches Persian verb and repetition variants accurately", () => {
  for (const spoken of [
    "هی خانه لامپ آشپزخانه روشن بشه",
    "هی خونه لامپ آشپزخانه روشن بشه",
    "لامپ آشپزخانه روشن بشود",
    "لامپ آشپزخانه روشن روشن",
    "لامپ آشپزخونه رو روشن کن",
    "هی خانه لامپ آشپزخانه روشن",
  ]) {
    const matched = matchVoiceText(spoken, sampleCommands);
    assert.equal(matched?.command.id, "cmd-on");
  }
});

test("never confuses on and off commands", () => {
  assert.equal(
    matchVoiceText("لامپ آشپزخانه خاموش بشود", sampleCommands)?.command.id,
    "cmd-off",
  );
  assert.equal(matchVoiceText("لامپ آشپزخانه خاموش", [sampleCommands[0]!]), null);
});

test("enforces strict matching when matchingMode is exact", () => {
  assert.equal(matchVoiceText("تست دقیق", sampleCommands)?.command.id, "cmd-exact");
  assert.equal(matchVoiceText("تست دقیق بشه", sampleCommands), null);
});
