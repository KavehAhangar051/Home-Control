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

export type VoiceStatePolarity = "on" | "off" | "mixed" | null;

export interface PrecomputedCustomCommandDescriptor {
  tokenCount: number;
  polarity: VoiceStatePolarity;
  sortedCmd: string;
  phoneticCmd: string;
  compactCmd: string;
  baseThreshold: number;
}

export interface PreparedTranscriptMatchState {
  transcript: string;
  tokens: ReadonlyArray<string>;
  polarity: VoiceStatePolarity;
  sortedFull: string;
  phoneticFull: string;
  compactFull: string;
  negated: boolean | null;
  statusQuestion: boolean | null;
}

function extractStatePolarity(tokens: ReadonlyArray<string>): VoiceStatePolarity {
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

function extractStatePolarityRange(
  tokens: ReadonlyArray<string>,
  start: number,
  end: number,
): VoiceStatePolarity {
  let hasOn = false;
  let hasOff = false;

  for (let i = start; i < end; i++) {
    if (tokens[i] === "روشن") hasOn = true;
    else if (tokens[i] === "خاموش") hasOff = true;
  }

  if (hasOn && hasOff) return "mixed";

  if (hasOn) return "on";

  if (hasOff) return "off";

  return null;
}

function foldColloquialHomeWord(word: string): string {
  if (word === "خونه" || word === "خون") return "خانه";

  if (word.endsWith("خونه") && word.length > 4) {
    return `${word.slice(0, -4)}خانه`;
  }

  return word;
}

/**
 * Fast phonetic + spaceless similarity scorer when both operands already have
 * precomputed phonetic and spaceless-compact forms.
 */
export function computePrecomputedPhoneticSimilarity(
  phoneticA: string,
  compactA: string,
  phoneticB: string,
  compactB: string,
  minThreshold: number,
  computeSimilarity: SimilarityScorer,
): number {
  if (!phoneticA || !phoneticB) return 0;

  if (phoneticA === phoneticB || compactA === compactB) return 1;

  let best = computeSimilarity(phoneticA, phoneticB, minThreshold);

  if (best >= 0.98) return best;

  if (compactA !== phoneticA || compactB !== phoneticB) {
    const compactScore = computeSimilarity(compactA, compactB, minThreshold);

    if (compactScore > best) {
      best = compactScore;
    }
  }

  return best;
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

  if (phoneticA === phoneticB) return 1;

  let best = computeSimilarity(phoneticA, phoneticB, minThreshold);

  if (best >= 0.98) return best;

  const compactA = phoneticA.replaceAll(" ", "");
  const compactB = phoneticB.replaceAll(" ", "");

  if (compactA !== phoneticA || compactB !== phoneticB) {
    const compactScore =
      compactA === compactB ? 1 : computeSimilarity(compactA, compactB, minThreshold);

    if (compactScore > best) {
      best = compactScore;
    }
  }

  return best;
}

export function compileCustomCommandDescriptor(
  commandPhrase: string,
  shortThreshold: number,
  defaultThreshold: number,
  normalizePhonetics: PhoneticNormalizer,
): PrecomputedCustomCommandDescriptor | null {
  const cmdTokens = extractOrderedSemanticTokens(commandPhrase);

  if (cmdTokens.length === 0) return null;

  const sortedCmd = cmdTokens.length > 1 ? [...cmdTokens].sort().join(" ") : cmdTokens[0];
  const phoneticCmd = normalizePhonetics(sortedCmd);

  if (!phoneticCmd) return null;

  return {
    tokenCount: cmdTokens.length,
    polarity: extractStatePolarity(cmdTokens),
    sortedCmd,
    phoneticCmd,
    compactCmd: phoneticCmd.replaceAll(" ", ""),
    baseThreshold: sortedCmd.length <= 4 ? shortThreshold : defaultThreshold,
  };
}

export function prepareTranscriptMatchState(
  transcript: string,
  normalizePhonetics: PhoneticNormalizer,
  precomputedTokens?: ReadonlyArray<string>,
): PreparedTranscriptMatchState {
  const tokens = precomputedTokens ?? extractOrderedSemanticTokens(transcript);

  const sortedFull =
    tokens.length === 0 ? "" : tokens.length > 1 ? [...tokens].sort().join(" ") : tokens[0];

  const phoneticFull = sortedFull ? normalizePhonetics(sortedFull) : "";

  return {
    transcript,
    tokens,
    polarity: extractStatePolarity(tokens),
    sortedFull,
    phoneticFull,
    compactFull: phoneticFull ? phoneticFull.replaceAll(" ", "") : "",
    negated: null,
    statusQuestion: null,
  };
}

/**
 * Fast-path scorer for a precompiled custom voice command against a pre-parsed transcript.
 * Assumes the caller has already rejected human-addressed speech once per utterance.
 */
export function scorePreparedCustomCommand(
  cmd: PrecomputedCustomCommandDescriptor,
  state: PreparedTranscriptMatchState,
  conversationalMode: boolean,
  normalizePhonetics: PhoneticNormalizer,
  computeSimilarity: SimilarityScorer,
  overrideBaseThreshold?: number,
): number {
  const transcriptTokens = state.tokens;

  if (cmd.tokenCount === 0 || transcriptTokens.length === 0) return 0;

  // Never match an "on" command against an "off" utterance, a negated utterance, or a status question.
  if (cmd.polarity && cmd.polarity !== "mixed") {
    if (state.negated === null) {
      state.negated = isVoicePhraseNegated(state.transcript);
    }

    if (state.negated) return 0;

    if (state.statusQuestion === null) {
      state.statusQuestion = isVoiceStatusQuestion(state.transcript);
    }

    if (state.statusQuestion) return 0;

    if (state.polarity && state.polarity !== "mixed" && state.polarity !== cmd.polarity) {
      return 0;
    }
  }

  const baseThreshold = overrideBaseThreshold ?? cmd.baseThreshold;

  const effectiveThreshold = conversationalMode
    ? cmd.tokenCount <= 1
      ? Math.max(baseThreshold, 0.92)
      : Math.max(baseThreshold, 0.83)
    : baseThreshold;

  let best = computePrecomputedPhoneticSimilarity(
    cmd.phoneticCmd,
    cmd.compactCmd,
    state.phoneticFull,
    state.compactFull,
    effectiveThreshold,
    computeSimilarity,
  );

  if (best >= 0.99) return best;

  // Slide windows over longer casual home speech (e.g. "بیا قبل شام لامپ آشپزخونه رو روشن کن").
  if (transcriptTokens.length > cmd.tokenCount) {
    const minWindow = Math.max(1, cmd.tokenCount - 1);
    const maxWindow = Math.min(transcriptTokens.length, cmd.tokenCount + 1);
    const windowThreshold = Math.max(effectiveThreshold, 0.84);
    const cmdPhonLen = cmd.phoneticCmd.length;
    const cmdCompLen = cmd.compactCmd.length;
    const sliceScratch: string[] = [];

    for (let size = maxWindow; size >= minWindow; size--) {
      for (let start = 0; start <= transcriptTokens.length - size; start++) {
        const end = start + size;

        // Exact O(1) length-ratio lower bound: skip sorting/phonetics if neither spaced nor
        // compact Levenshtein similarity can mathematically reach windowThreshold.
        let winCompLen = 0;

        for (let k = start; k < end; k++) {
          winCompLen += transcriptTokens[k].length;
        }

        const winPhonLen = winCompLen + (size - 1);

        const phonRatio =
          winPhonLen <= cmdPhonLen ? winPhonLen / cmdPhonLen : cmdPhonLen / winPhonLen;

        const compRatio =
          winCompLen <= cmdCompLen ? winCompLen / cmdCompLen : cmdCompLen / winCompLen;

        if (phonRatio < windowThreshold && compRatio < windowThreshold) {
          continue;
        }

        if (cmd.polarity && cmd.polarity !== "mixed") {
          if (extractStatePolarityRange(transcriptTokens, start, end) !== cmd.polarity) {
            continue;
          }
        }

        let sortedWindow: string;

        if (size === 1) {
          sortedWindow = transcriptTokens[start];
        } else {
          sliceScratch.length = size;

          for (let k = 0; k < size; k++) {
            sliceScratch[k] = transcriptTokens[start + k];
          }

          sliceScratch.sort();
          sortedWindow = sliceScratch.join(" ");
        }

        const phoneticWindow = normalizePhonetics(sortedWindow);

        if (!phoneticWindow) continue;

        const compactWindow = phoneticWindow.replaceAll(" ", "");

        const score = computePrecomputedPhoneticSimilarity(
          cmd.phoneticCmd,
          cmd.compactCmd,
          phoneticWindow,
          compactWindow,
          windowThreshold,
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

  const compiled = compileCustomCommandDescriptor(
    commandPhrase,
    baseThreshold,
    baseThreshold,
    normalizePhonetics,
  );

  if (!compiled) return 0;

  const state = prepareTranscriptMatchState(
    transcript,
    normalizePhonetics,
    precomputedTranscriptTokens,
  );

  return scorePreparedCustomCommand(
    compiled,
    state,
    conversationalMode,
    normalizePhonetics,
    computeSimilarity,
    baseThreshold,
  );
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

  if (count === 1) return [subjectTokens[0]];

  const seen = new Set<string>();
  const candidates: string[] = [];

  const addRange = (start: number, end: number) => {
    let text = subjectTokens[start];

    for (let i = start + 1; i < end; i++) {
      text += ` ${subjectTokens[i]}`;
    }

    if (text && !seen.has(text)) {
      seen.add(text);
      candidates.push(text);
    }
  };

  // Full subject first
  addRange(0, count);

  const maxSpan = Math.min(4, count);

  if (anchorSide === "end") {
    // Persian SOV: device name immediately precedes "روشن/خاموش" (e.g. "... قبل شام [لامپ اشپزخانه] روشن کن")
    for (let len = maxSpan; len >= 1; len--) {
      addRange(count - len, count);
    }
  } else {
    for (let len = maxSpan; len >= 1; len--) {
      addRange(0, len);
    }
  }

  // Also include interior 1-3 word spans when filler/chatter follows the device name
  for (let len = Math.min(3, count - 1); len >= 1; len--) {
    for (let start = 0; start <= count - len; start++) {
      addRange(start, start + len);
    }
  }

  return candidates;
}

interface CompiledWakeWord {
  rawWake: string;
  normalizerRef: PhoneticNormalizer;
  cleanWake: string;
  tokenCount: number;
  wakeNormalized: string;
  wakePhonetic: string;
  wakeCompact: string;
  threshold: number;
}

let cachedWakeWord: CompiledWakeWord | null = null;

function getCompiledWakeWord(
  wakeWord: string,
  normalizePhonetics: PhoneticNormalizer,
): CompiledWakeWord {
  if (
    cachedWakeWord &&
    cachedWakeWord.rawWake === wakeWord &&
    cachedWakeWord.normalizerRef === normalizePhonetics
  ) {
    return cachedWakeWord;
  }

  const cleanWake = normalizeStrictVoicePhrase(wakeWord);
  const wakeTokens = cleanWake ? cleanWake.split(" ").filter(Boolean) : [];
  let wakeNormalized = "";

  for (let i = 0; i < wakeTokens.length; i++) {
    if (i > 0) wakeNormalized += " ";

    wakeNormalized += foldColloquialHomeWord(wakeTokens[i]);
  }

  const wakePhonetic = wakeNormalized ? normalizePhonetics(wakeNormalized) : "";

  cachedWakeWord = {
    rawWake: wakeWord,
    normalizerRef: normalizePhonetics,
    cleanWake,
    tokenCount: wakeTokens.length,
    wakeNormalized,
    wakePhonetic,
    wakeCompact: wakePhonetic ? wakePhonetic.replaceAll(" ", "") : "",
    threshold: wakeNormalized.length <= 5 ? 0.78 : 0.8,
  };

  return cachedWakeWord;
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
  const compiled = getCompiledWakeWord(wakeWord, normalizePhonetics);

  if (!compiled.cleanWake) {
    return { matched: true, remainder: transcript.trim() };
  }

  const cleanTranscript = normalizeStrictVoicePhrase(transcript);

  if (!cleanTranscript) {
    return { matched: false, remainder: "" };
  }

  // O(1) exact prefix fast-path for clean hits ("هی خانه لامپ روشن کن")
  if (cleanTranscript === compiled.cleanWake) {
    return { matched: true, remainder: "" };
  }

  if (
    cleanTranscript.startsWith(compiled.cleanWake) &&
    cleanTranscript.charCodeAt(compiled.cleanWake.length) === 32
  ) {
    return {
      matched: true,
      remainder: cleanTranscript.slice(compiled.cleanWake.length + 1).trim(),
    };
  }

  const transcriptTokens = cleanTranscript.split(" ").filter(Boolean);

  if (compiled.tokenCount === 0 || transcriptTokens.length < compiled.tokenCount) {
    return { matched: false, remainder: "" };
  }

  const foldedTokens: string[] = [];

  for (let i = 0; i < transcriptTokens.length; i++) {
    foldedTokens.push(foldColloquialHomeWord(transcriptTokens[i]));
  }

  const minWindow = Math.max(1, compiled.tokenCount - 1);
  const maxWindow = Math.min(transcriptTokens.length, compiled.tokenCount + 1);
  const wakePhonLen = compiled.wakePhonetic.length;
  const wakeCompLen = compiled.wakeCompact.length;
  const threshold = compiled.threshold;

  for (let start = 0; start < transcriptTokens.length; start++) {
    for (let len = maxWindow; len >= minWindow; len--) {
      const end = start + len;

      if (end > transcriptTokens.length) continue;

      let sliceCompLen = 0;

      for (let k = start; k < end; k++) {
        sliceCompLen += foldedTokens[k].length;
      }

      const slicePhonLen = sliceCompLen + (len - 1);

      const phonRatio =
        slicePhonLen <= wakePhonLen ? slicePhonLen / wakePhonLen : wakePhonLen / slicePhonLen;

      const compRatio =
        sliceCompLen <= wakeCompLen ? sliceCompLen / wakeCompLen : wakeCompLen / sliceCompLen;

      if (phonRatio < threshold && compRatio < threshold) continue;

      let slice = foldedTokens[start];

      for (let k = start + 1; k < end; k++) {
        slice += ` ${foldedTokens[k]}`;
      }

      if (slice === compiled.wakeNormalized) {
        return {
          matched: true,
          remainder: transcriptTokens.slice(end).join(" ").trim(),
        };
      }

      const slicePhonetic = normalizePhonetics(slice);

      if (!slicePhonetic) continue;

      const sliceCompact = slicePhonetic.replaceAll(" ", "");

      const score = computePrecomputedPhoneticSimilarity(
        compiled.wakePhonetic,
        compiled.wakeCompact,
        slicePhonetic,
        sliceCompact,
        threshold,
        computeSimilarity,
      );

      if (score >= threshold) {
        return {
          matched: true,
          remainder: transcriptTokens.slice(end).join(" ").trim(),
        };
      }
    }
  }

  return { matched: false, remainder: "" };
}
