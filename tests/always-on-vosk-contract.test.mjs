import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareClosedVoiceDispatch } from "../scripts/native/closed-voice-dispatch.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";

async function generateVoiceSources() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "always-on-vosk-contract-"));
  await prepareAlwaysOnVoiceService(directory, "com.example.voicecontract");
  await prepareKotlinVoiceEngine(directory, "com.example.voicecontract");
  await prepareClosedVoiceDispatch(directory, "com.example.voicecontract");
  return {
    directory,
    service: await readFile(path.join(directory, "AlwaysOnVoiceService.java"), "utf8"),
    plugin: await readFile(path.join(directory, "KotlinVoicePlugin.kt"), "utf8"),
    dsp: await readFile(path.join(directory, "VoiceAudioDsp.kt"), "utf8"),
    closedDispatch: await readFile(path.join(directory, "ClosedVoiceDispatch.java"), "utf8"),
  };
}

describe("Always-on Vosk latency and dispatch contract", () => {
  it("uses Vosk exclusively for always-on recognition", async () => {
    const generated = await generateVoiceSources();
    try {
      assert.match(generated.service, /void reload\(\)[\s\S]*?useVosk\(\)/);
      assert.doesNotMatch(
        generated.service,
        /SherpaAsrEngine|SherpaSessions|SherpaModelStore|selectedDirectory\(\)/,
      );
      assert.match(generated.plugin, /alwaysOnEngine", "vosk"/);
    } finally {
      await rm(generated.directory, { recursive: true, force: true });
    }
  });

  it("requires stable wake-only partials but accepts a wake-plus-command partial immediately", async () => {
    const generated = await generateVoiceSources();
    try {
      const decoder = generated.service.slice(
        generated.service.indexOf("private final class UtteranceDecoder"),
        generated.service.indexOf("private boolean isPhoneCallActive"),
      );
      assert.match(generated.service, /WAKE_PARTIAL_PROBE_INTERVAL_MS = 48L/);
      assert.match(generated.service, /COMMAND_PARTIAL_PROBE_INTERVAL_MS = 64L/);
      assert.match(
        generated.service,
        /decoder\.waitingForWake\s+\? WAKE_PARTIAL_PROBE_INTERVAL_MS\s+: COMMAND_PARTIAL_PROBE_INTERVAL_MS/,
      );
      assert.match(decoder, /stableWakeOnlyPartialHits >= 2/);
      assert.match(decoder, /partialMatch == 2 \|\| stableWakeOnly/);
      assert.match(decoder, /finalWakeOnly = match == 1/);
      assert.match(generated.service, /stablePartialHits >= 2[\s\S]*SILENCE_END_STABLE_PARTIAL_MS/);
      assert.match(generated.service, /SILENCE_END_STABLE_PARTIAL_MS = 160L/);
    } finally {
      await rm(generated.directory, { recursive: true, force: true });
    }
  });

  it("tracks recognition, JS queueing, and closed-app command-send stages without recording transcripts", async () => {
    const generated = await generateVoiceSources();
    try {
      assert.match(generated.service, /recordAlwaysOnRecognitionLatencyMs\(/);
      assert.match(generated.service, /recordAlwaysOnDispatchQueueMs\(/);
      assert.match(generated.closedDispatch, /recordAlwaysOnClosedActionSendMs\(/);
      assert.match(generated.closedDispatch, /static synchronized void prewarm\(Context context\)/);
      assert.match(generated.closedDispatch, /dispatchSocket\.attachPayload\(payload, dispatchStartedAtMs\)/);
      assert.match(generated.closedDispatch, /states\.isNull\(pinKey\)/);
      assert.match(generated.closedDispatch, /awaitingDispatchState/);
      assert.match(generated.closedDispatch, /requestDispatchState\(\)/);
      assert.match(generated.closedDispatch, /STATES_CACHE_TTL_MS = 6000L/);
      assert.match(generated.closedDispatch, /}, STATES_CACHE_TTL_MS\)/);
      assert.match(generated.closedDispatch, /if \(payload == null \|\| !awaitingDispatchState\) return;/);
      const prewarmBlock = generated.closedDispatch.slice(
        generated.closedDispatch.indexOf("private void prewarmSocket"),
        generated.closedDispatch.indexOf("private boolean valid"),
      );
      assert.doesNotMatch(prewarmBlock, /send\(payload\)/);
      assert.match(generated.service, /ClosedVoiceDispatch\.prewarm\(AlwaysOnVoiceService\.this\)/);
      assert.match(generated.plugin, /lastAlwaysOnRecognitionLatencyMs/);
      assert.match(generated.plugin, /lastAlwaysOnDispatchQueueMs/);
      assert.match(generated.plugin, /lastAlwaysOnClosedActionSendMs/);
      assert.match(generated.dsp, /AtomicLong\(-1L\)/);
      const jsBridge = await readFile(
        new URL("../features/iot/hooks/useAlwaysOnVoiceBridge.ts", import.meta.url),
        "utf8",
      );
      assert.match(jsBridge, /native-result-to-action-dispatch=/);
      assert.match(jsBridge, /js-handler=/);
    } finally {
      await rm(generated.directory, { recursive: true, force: true });
    }
  });

  it("uses folded protected tokens, updates lastPayload after send, isolates pre-roll DC state, and skips abort penalty on finalWakeOnly", async () => {
    const generated = await generateVoiceSources();
    try {
      assert.match(generated.closedDispatch, /private static Set<String> foldedWordSet\(String\.\.\. words\)/);
      assert.match(generated.closedDispatch, /FALLBACK_FILLER_TOKENS = foldedWordSet\(/);
      assert.match(generated.closedDispatch, /PROTECTED_ACTION_TOKENS = foldedWordSet\(/);
      assert.match(generated.closedDispatch, /PROTECTED_NUMBER_TOKENS = foldedWordSet\(/);
      assert.match(generated.closedDispatch, /private static boolean isProtectedFallbackToken\(String token\)/);
      assert.match(generated.closedDispatch, /private static boolean isProtectedMismatch\(String a, String b\)/);
      assert.doesNotMatch(generated.closedDispatch, /Arrays\.asList\(/);

      const sendActionBlock = generated.closedDispatch.slice(
        generated.closedDispatch.indexOf("private void sendActionIfReady("),
        generated.closedDispatch.indexOf("void timeout()"),
      );
      const sendIdx = sendActionBlock.indexOf("send(payload);");
      const lastPayloadIdx = sendActionBlock.indexOf("ClosedVoiceDispatch.this.lastPayload = payload;");
      const lastSentIdx = sendActionBlock.indexOf("ClosedVoiceDispatch.this.lastSent = SystemClock.elapsedRealtime();");
      assert.ok(sendIdx > 0, "send(payload); must exist in sendActionIfReady");
      assert.ok(lastPayloadIdx > sendIdx, "lastPayload must be updated after send(payload)");
      assert.ok(lastSentIdx > sendIdx, "lastSent must be updated after send(payload)");

      assert.match(generated.service, /float\[\] rawPreRollDc = new float\[2\];/);
      assert.match(
        generated.service,
        /if \(!preRollDcDone\[slot\]\)\s*\{\s*VoiceAudioDsp\.applyDcBlockInPlace\(preRoll\[slot\], 0, len, rawPreRollDc\);/,
      );
      assert.match(
        generated.service,
        /if \(earlyUnkAbort && !decoder\.sawCommandResult && !decoder\.finalWakeOnly\)/,
      );
    } finally {
      await rm(generated.directory, { recursive: true, force: true });
    }
  });

  it("rejects protected action/number mismatches while allowing one non-protected token or folded filler difference", () => {
    const normalizePersianFast = (raw) => {
      if (!raw) return "";
      let out = "";
      let prevSpace = true;
      for (let i = 0; i < raw.length; i++) {
        let c = raw[i];
        const code = raw.charCodeAt(i);
        if (
          c <= " " ||
          c === "\u200c" ||
          c === "\u200d" ||
          c === "\u00a0" ||
          c === "\u060c" ||
          c === "\u061b" ||
          c === "\u061f"
        ) {
          if (!prevSpace) {
            out += " ";
            prevSpace = true;
          }
          continue;
        }
        if ((code >= 0x064b && code <= 0x065f) || code === 0x0670) {
          continue;
        }
        if (c === "\u064a" || c === "\u0649") c = "\u06cc";
        else if (c === "\u0643") c = "\u06a9";
        else if (c === "\u0629" || c === "\u06c0") c = "\u0647";
        else if (c === "\u0623" || c === "\u0625" || c === "\u0622") c = "\u0627";
        else if (c >= "A" && c <= "Z") c = String.fromCharCode(code + 32);
        out += c;
        prevSpace = false;
      }
      return out.endsWith(" ") ? out.slice(0, -1) : out;
    };

    const foldPersianPhonetics = (normalized) => {
      if (!normalized) return "";
      let out = "";
      for (const c of normalized) {
        if (c === "\u063a") out += "\u0642";
        else if (c === "\u0635" || c === "\u062b") out += "\u0633";
        else if (c === "\u0636" || c === "\u0638" || c === "\u0630") out += "\u0632";
        else if (c === "\u0647" || c === "\u062d") out += "\u062d";
        else if (c === "\u0637") out += "\u062a";
        else if (c === "\u0639" || c === "\u0621" || c === "\u0626" || c === "\u0624") out += "\u0627";
        else if (c === "\u0698") out += "\u062c";
        else out += c;
      }
      return out;
    };

    const foldColloquialWord = (word) => {
      if (word === "خونه" || word === "خون") return "خانه";
      if (word.endsWith("خونه") && word.length > 4) {
        return `${word.slice(0, word.length - 4)}خانه`;
      }
      return word;
    };

    const buildConsonantSkeleton = (word) => {
      const folded = foldPersianPhonetics(foldColloquialWord(word)).replaceAll(" ", "");
      if (!folded) return "";
      if (folded.length <= 2) return folded;
      const first = folded[0];
      let out = first === "ا" || first === "و" || first === "ی" ? "ا" : first;
      for (let i = 1; i < folded.length; i++) {
        const ch = folded[i];
        if (ch === "ا" || ch === "و" || ch === "ی") continue;
        if (out[out.length - 1] !== ch) out += ch;
      }
      return out.length >= 2 ? out : folded;
    };

    const foldedWordSet = (...words) =>
      new Set(
        words
          .map((word) => foldPersianPhonetics(normalizePersianFast(word)))
          .filter(Boolean),
      );

    const FALLBACK_FILLER_TOKENS = foldedWordSet("رو", "را", "لطفا", "لطفاً", "برام");
    const PROTECTED_ACTION_TOKENS = foldedWordSet(
      "روشن",
      "خاموش",
      "باز",
      "ببند",
      "بسته",
      "فعال",
      "غیرفعال",
      "وصل",
      "قطع",
      "بالا",
      "پایین",
      "کم",
      "زیاد",
    );
    const PROTECTED_NUMBER_TOKENS = foldedWordSet(
      "صفر",
      "یک",
      "دو",
      "سه",
      "چهار",
      "پنج",
      "شش",
      "هفت",
      "هشت",
      "نه",
      "ده",
    );

    const isProtectedFallbackToken = (token) => {
      if (!token) return false;
      if (PROTECTED_ACTION_TOKENS.has(token) || PROTECTED_NUMBER_TOKENS.has(token)) {
        return true;
      }
      for (const c of token) {
        if ((c >= "0" && c <= "9") || (c >= "\u06F0" && c <= "\u06F9") || (c >= "\u0660" && c <= "\u0669")) {
          return true;
        }
      }
      return false;
    };

    const isProtectedMismatch = (a, b) => isProtectedFallbackToken(a) || isProtectedFallbackToken(b);

    const stripFallbackFillers = (text) => {
      const trimmed = text.trim();
      if (!trimmed) return [];
      const raw = trimmed.split(" ");
      const filtered = raw.filter((token) => token && !FALLBACK_FILLER_TOKENS.has(token));
      return filtered.length > 0 ? filtered : raw.filter(Boolean);
    };

    const fallbackTokensMatch = (a, b) =>
      a === b ||
      (Math.min(a.length, b.length) >= 3 &&
        Math.abs(a.length - b.length) <= 2 &&
        buildConsonantSkeleton(a) === buildConsonantSkeleton(b));

    const fallbackSimilarity = (a, b) => {
      const tokensA = stripFallbackFillers(foldPersianPhonetics(normalizePersianFast(a)));
      const tokensB = stripFallbackFillers(foldPersianPhonetics(normalizePersianFast(b)));
      if (tokensA.length === 0 || tokensB.length === 0) return 0.0;
      const diff = Math.abs(tokensA.length - tokensB.length);
      if (diff > 1) return 0.0;
      const maxLen = Math.max(tokensA.length, tokensB.length);
      if (diff === 0) {
        let hits = 0;
        for (let i = 0; i < tokensA.length; i++) {
          if (fallbackTokensMatch(tokensA[i], tokensB[i])) {
            hits++;
          } else if (isProtectedMismatch(tokensA[i], tokensB[i])) {
            return 0.0;
          }
        }
        return hits / maxLen;
      }
      const shorter = tokensA.length < tokensB.length ? tokensA : tokensB;
      const longer = tokensA.length < tokensB.length ? tokensB : tokensA;
      let bestHits = 0;
      let foundValid = false;
      for (let skip = 0; skip < longer.length; skip++) {
        if (isProtectedFallbackToken(longer[skip])) continue;
        let hits = 0;
        let valid = true;
        for (let i = 0; i < shorter.length; i++) {
          const j = i < skip ? i : i + 1;
          if (fallbackTokensMatch(shorter[i], longer[j])) {
            hits++;
          } else if (isProtectedMismatch(shorter[i], longer[j])) {
            valid = false;
            break;
          }
        }
        if (valid) {
          foundValid = true;
          if (hits > bestHits) bestHits = hits;
        }
      }
      return foundValid ? bestHits / maxLen : 0.0;
    };

    assert.equal(fallbackSimilarity("چراغ سالن روشن", "چراغ سالن خاموش"), 0.0);
    assert.equal(fallbackSimilarity("چراغ سالن", "چراغ سالن روشن"), 0.0);
    assert.equal(fallbackSimilarity("چراغ اتاق یک روشن", "چراغ اتاق دو روشن"), 0.0);
    assert.equal(fallbackSimilarity("چراغ اتاق هفت روشن", "چراغ اتاق هشت روشن"), 0.0);
    assert.ok(fallbackSimilarity("چراغ حال روشن", "چراغ سالن روشن") >= 0.66);
    assert.equal(fallbackSimilarity("چراغ سالن لطفا روشن", "چراغ سالن روشن"), 1.0);
  });
});
