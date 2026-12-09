import {
  extractOrderedSemanticTokens,
  isHumanAddressedSpeech,
  isVoicePhraseNegated,
  isVoiceStatusQuestion,
  normalizeStrictVoicePhrase,
} from "@/features/iot";

export interface WakeWordMatchResult {
  matched: boolean;
  remainder: string;
}

export type SimilarityScorer = (a: string, b: string, minThreshold: number) => number;

export type PhoneticNormalizer = (text: string) => string;

function extractStatePolarity(tokens: ReadonlyArray<string>): "on" | "off" | "mixed" | null {
  let hasOn = false;
  let hasOff = false;

  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === "روشن") hasOn = true;
    else if (tokens[i] === "خاموش") hasOff = true;
  }

  if (hasOn && hasOff) return "mixed";

  if (hasOn) return "on";

  if (hasOff) return "off";

  return null;
}

/**
 * Computes phonetic + spaceless-compact similarity so Persian ASR word splits
 * (e.g. "اشپز خونه" vs "آشپزخانه" or "اشپرخانه") score accurately without weakening
 * rejection of unrelated phrases.
 */
export function computePersianPhoneticSimilarity(
  a: string,
  b: string,
  minThreshold: number,
  normalizePhonetics: PhoneticNormalizer,
  computeSimilarity: SimilarityScorer,
): number {
  const phoneticA = normalizePhonetics(a);
  const phoneticB = normalizePhonetics(b);

  if (!phoneticA || !phoneticB) return 0;

  let best = computeSimilarity(phoneticA, phoneticB, minThreshold);

  if (best >= 0.98) return best;

  const compactA = phoneticA.replaceAll(" ", "");
  const compactB = phoneticB.replaceAll(" ", "");

  if (compactA !== phoneticA || compactB !== phoneticB) {
    const compactScore = computeSimilarity(compactA, compactB, minThreshold);

    if (compactScore > best) {
      best = compactScore;
    }
  }

  return best;
}

/**
 * Matches a custom semantic voice command against either the full utterance or a
 * sliding sub-window inside longer natural Persian conversation while enforcing
 * polarity ("روشن" vs "خاموش") and negation ("نکن"/"نشه") safety.
 */
export function scoreSemanticCustomCommand(
  commandPhrase: string,
  transcript: string,
  baseThreshold: number,
  conversationalMode: boolean,
  normalizePhonetics: PhoneticNormalizer,
  computeSimilarity: SimilarityScorer,
  precomputedTranscriptTokens?: ReadonlyArray<string>,
): number {
  if (isHumanAddressedSpeech(transcript)) return 0;

  const cmdTokens = extractOrderedSemanticTokens(commandPhrase);
  const transcriptTokens = precomputedTranscriptTokens ?? extractOrderedSemanticTokens(transcript);

  if (cmdTokens.length === 0 || transcriptTokens.length === 0) return 0;

  const cmdPolarity = extractStatePolarity(cmdTokens);
  const transcriptPolarity = extractStatePolarity(transcriptTokens);

  // Never match an "on" command against an "off" utterance, a negated utterance, or a status question.
  if (cmdPolarity && cmdPolarity !== "mixed") {
    if (isVoicePhraseNegated(transcript) || isVoiceStatusQuestion(transcript)) return 0;

    if (
      transcriptPolarity &&
      transcriptPolarity !== "mixed" &&
      transcriptPolarity !== cmdPolarity
    ) {
      return 0;
    }
  }

  const sortedCmd = cmdTokens.length > 1 ? [...cmdTokens].sort().join(" ") : cmdTokens[0];

  const sortedFull =
    transcriptTokens.length > 1 ? [...transcriptTokens].sort().join(" ") : transcriptTokens[0];

  const effectiveThreshold = conversationalMode
    ? cmdTokens.length <= 1
      ? Math.max(baseThreshold, 0.92)
      : Math.max(baseThreshold, 0.83)
    : baseThreshold;

  let best = computePersianPhoneticSimilarity(
    sortedCmd,
    sortedFull,
    effectiveThreshold,
    normalizePhonetics,
    computeSimilarity,
  );

  // Slide windows over longer casual home speech (e.g. "بیا عزیزم قبل شام لامپ آشپزخونه رو روشن کن").
  if (transcriptTokens.length > cmdTokens.length) {
    const minWindow = Math.max(1, cmdTokens.length - 1);
    const maxWindow = Math.min(transcriptTokens.length, cmdTokens.length + 1);
    const windowThreshold = Math.max(effectiveThreshold, 0.84);

    for (let size = maxWindow; size >= minWindow; size--) {
      for (let start = 0; start <= transcriptTokens.length - size; start++) {
        const slice = transcriptTokens.slice(start, start + size);

        if (cmdPolarity && cmdPolarity !== "mixed") {
          const slicePolarity = extractStatePolarity(slice);

          if (slicePolarity !== cmdPolarity) continue;
        }

        const sortedWindow = slice.length > 1 ? slice.sort().join(" ") : slice[0];

        const score = computePersianPhoneticSimilarity(
          sortedCmd,
          sortedWindow,
          windowThreshold,
          normalizePhonetics,
          computeSimilarity,
        );

        if (score > best) {
          best = score;

          if (best >= 0.99) return best;
        }
      }
    }
  }

  return best >= effectiveThreshold ? best : 0;
}

/**
 * Generates candidate subject sub-phrases from tokens surrounding an action word,
 * prioritizing contiguous spans closest to the action verb in natural Persian sentences.
 */
export function buildAnchoredSubjectSubphrases(
  subjectTokens: ReadonlyArray<string>,
  anchorSide: "end" | "start" = "end",
): string[] {
  const count = subjectTokens.length;

  if (count === 0) return [];

  const seen = new Set<string>();
  const candidates: string[] = [];

  const add = (text: string) => {
    if (text && !seen.has(text)) {
      seen.add(text);
      candidates.push(text);
    }
  };

  // Full subject first
  add(subjectTokens.join(" "));

  const maxSpan = Math.min(4, count);

  if (anchorSide === "end") {
    // Persian SOV: device name immediately precedes "روشن/خاموش" (e.g. "... قبل شام [لامپ اشپزخانه] روشن کن")
    for (let len = maxSpan; len >= 1; len--) {
      add(subjectTokens.slice(count - len, count).join(" "));
    }
  } else {
    for (let len = maxSpan; len >= 1; len--) {
      add(subjectTokens.slice(0, len).join(" "));
    }
  }

  // Also include interior 1-3 word spans when filler/chatter follows the device name
  for (let len = Math.min(3, count - 1); len >= 1; len--) {
    for (let start = 0; start <= count - len; start++) {
      add(subjectTokens.slice(start, start + len).join(" "));
    }
  }

  return candidates;
}

/**
 * Fuzzy wake-word detector for Always-On listening.
 * Tolerates minor Persian ASR slips (e.g. "هی خونه" / "ای خانه" for wake word "هی خانه").
 */
export function extractAfterWakeWord(
  transcript: string,
  wakeWord: string,
  normalizePhonetics: PhoneticNormalizer,
  computeSimilarity: SimilarityScorer,
): WakeWordMatchResult {
  const cleanWake = normalizeStrictVoicePhrase(wakeWord);
  const cleanTranscript = normalizeStrictVoicePhrase(transcript);

  if (!cleanWake) {
    return { matched: true, remainder: transcript.trim() };
  }

  if (!cleanTranscript) {
    return { matched: false, remainder: "" };
  }

  const wakeTokens = cleanWake.split(" ").filter(Boolean);
  const transcriptTokens = cleanTranscript.split(" ").filter(Boolean);

  if (wakeTokens.length === 0 || transcriptTokens.length < wakeTokens.length) {
    return { matched: false, remainder: "" };
  }

  const wakeNormalized = wakeTokens
    .map((w) => (w === "خونه" ? "خانه" : w.endsWith("خونه") ? `${w.slice(0, -4)}خانه` : w))
    .join(" ");

  const minWindow = Math.max(1, wakeTokens.length - 1);
  const maxWindow = Math.min(transcriptTokens.length, wakeTokens.length + 1);
  const threshold = wakeNormalized.length <= 5 ? 0.78 : 0.8;

  for (let start = 0; start < transcriptTokens.length; start++) {
    for (let len = maxWindow; len >= minWindow; len--) {
      if (start + len > transcriptTokens.length) continue;

      const slice = transcriptTokens
        .slice(start, start + len)
        .map((w) => (w === "خونه" ? "خانه" : w.endsWith("خونه") ? `${w.slice(0, -4)}خانه` : w))
        .join(" ");

      const score = computePersianPhoneticSimilarity(
        wakeNormalized,
        slice,
        threshold,
        normalizePhonetics,
        computeSimilarity,
      );

      if (score >= threshold) {
        return {
          matched: true,
          remainder: transcriptTokens
            .slice(start + len)
            .join(" ")
            .trim(),
        };
      }
    }
  }

  return { matched: false, remainder: "" };
}
