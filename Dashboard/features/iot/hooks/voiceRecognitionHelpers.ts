import {
  areVoiceWordsEquivalent,
  foldPersianPhoneticFallback,
  normalizePersianVoiceText,
  normalizeSemanticVoicePhrase,
  splitGluedPersianTokens,
} from "@/features/iot/utils/voiceIntentMatching";

export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence?: number;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

export interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

export interface SpeechRecognitionResultEventLike {
  readonly resultIndex?: number;
  readonly results: SpeechRecognitionResultListLike;
}

/**
 * Extracts a deduplicated list of final N-best transcripts from a Web Speech API result event,
 * appending token-split fallback candidates when offline ASR glues Persian words together.
 */
export function buildSpeechRecognitionCandidateList(
  event: SpeechRecognitionResultEventLike,
): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];
  const fallbackCandidates: string[] = [];

  const addCandidate = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();

    if (!clean) return;

    const key = clean.toLowerCase();

    if (seen.has(key)) return;

    seen.add(key);
    candidates.push(clean);

    const split = splitGluedPersianTokens(clean);

    if (split && split !== clean) {
      const splitKey = split.toLowerCase();

      if (!seen.has(splitKey)) {
        seen.add(splitKey);
        fallbackCandidates.push(split);
      }
    }
  };

  for (let i = 0; i < event.results.length; i++) {
    const result = event.results[i];

    if (!result?.isFinal) continue;

    const primary = result[0]?.transcript;

    if (primary) {
      addCandidate(primary);
    }

    for (let j = 1; j < result.length; j++) {
      const alt = result[j]?.transcript;

      if (alt) {
        addCandidate(alt);
      }
    }
  }

  for (let i = 0; i < fallbackCandidates.length; i++) {
    candidates.push(fallbackCandidates[i]);
  }

  return candidates;
}

function stripLeadingWakeConnectors(text: string): string {
  return text.replace(/^(?:ی|و)\s+/u, "").trim();
}

function matchWakeTokensAtStart(
  transcriptTokens: readonly string[],
  wakeTokens: readonly string[],
  usePhoneticFallback: boolean,
): string | null {
  if (transcriptTokens.length < wakeTokens.length) return null;

  for (let i = 0; i < wakeTokens.length; i++) {
    const wakeToken = wakeTokens[i];
    const spokenToken = transcriptTokens[i];

    if (usePhoneticFallback) {
      if (!areVoiceWordsEquivalent(spokenToken, wakeToken)) {
        return null;
      }
    } else if (spokenToken !== wakeToken && !areVoiceWordsEquivalent(spokenToken, wakeToken)) {
      return null;
    }
  }

  const remainder = transcriptTokens.slice(wakeTokens.length).join(" ").trim();

  return stripLeadingWakeConnectors(remainder);
}

/**
 * Strips the configured wake-word prefix from a transcript if present; returns null otherwise.
 * Supports direct matching as well as glued/phonetically garbled Persian wake phrases.
 */
export function extractCommandAfterWakeWord(transcript: string, wakeWord: string): string | null {
  const cleanTranscript = normalizePersianVoiceText(transcript);
  const cleanWake = normalizePersianVoiceText(wakeWord);

  if (!cleanWake) return cleanTranscript;
  if (!cleanTranscript) return null;

  if (cleanTranscript === cleanWake) return "";

  if (cleanTranscript.startsWith(`${cleanWake} `)) {
    return stripLeadingWakeConnectors(cleanTranscript.slice(cleanWake.length + 1));
  }

  const semanticTranscript = normalizeSemanticVoicePhrase(cleanTranscript);
  const semanticWake = normalizeSemanticVoicePhrase(cleanWake);

  if (semanticTranscript === semanticWake) return "";

  if (semanticTranscript.startsWith(`${semanticWake} `)) {
    return stripLeadingWakeConnectors(semanticTranscript.slice(semanticWake.length + 1));
  }

  const wakeTokens = semanticWake.split(" ").filter(Boolean);
  const transcriptTokens = semanticTranscript.split(" ").filter(Boolean);

  const directTokenRemainder = matchWakeTokensAtStart(transcriptTokens, wakeTokens, false);

  if (directTokenRemainder !== null) {
    return directTokenRemainder;
  }

  // Fallback recovery for glued wake words (e.g., "هیخونه چراغ روشن") or phonetic drift.
  const splitTranscript = normalizeSemanticVoicePhrase(splitGluedPersianTokens(cleanTranscript));
  const splitTokens = splitTranscript.split(" ").filter(Boolean);
  const splitTokenRemainder = matchWakeTokensAtStart(splitTokens, wakeTokens, true);

  if (splitTokenRemainder !== null) {
    return splitTokenRemainder;
  }

  const compactWake = foldPersianPhoneticFallback(semanticWake).replace(/\s+/g, "");

  if (compactWake.length >= 3 && splitTokens.length > 0) {
    const firstPhonetic = foldPersianPhoneticFallback(splitTokens[0]);

    if (firstPhonetic === compactWake) {
      return stripLeadingWakeConnectors(splitTokens.slice(1).join(" "));
    }

    if (firstPhonetic.startsWith(compactWake) && firstPhonetic.length > compactWake.length + 1) {
      const rest = firstPhonetic.slice(compactWake.length);
      const tail = [rest, ...splitTokens.slice(1)].join(" ").trim();

      return stripLeadingWakeConnectors(tail);
    }
  }

  return null;
}

const HUMAN_ADDRESSED_VOCATIVES = new Set([
  "عزیزم",
  "عزیز",
  "عزیزیم",
  "عزیزجان",
  "عشقم",
  "نفسم",
  "گلم",
  "جونم",
  "جانم",
  "فدات",
  "قربونت",
  "دورت",
  "جیگرم",
  "خوشگلم",
  "مامان",
  "مادر",
  "بابا",
  "پدر",
  "داداش",
  "ابجی",
  "خواهر",
  "برادر",
  "همسر",
  "خانم",
  "اقا",
  "رفیق",
  "داش",
  "پسر",
  "دختر",
]);

const CONVERSATION_GUARD_BLOCKERS = new Set([
  "نکن",
  "نکنی",
  "نکنید",
  "نکنیم",
  "نشه",
  "نشو",
  "نشود",
  "نمیشه",
  "نمیشود",
  "نزن",
  "نزنید",
  "نبند",
  "نبندید",
  "نمیخوام",
  "نمیخواهم",
  "نباشه",
  "نباشد",
  "دیروز",
  "پریروز",
  "دیشب",
  "پریشب",
  "پارسال",
  "قبلا",
  "یادمه",
  "کردم",
  "کردی",
  "کرد",
  "کردیم",
  "کردند",
  "شدم",
  "شدی",
  "شد",
  "شدیم",
  "شدند",
  "بود",
  "بودم",
  "بودی",
  "بودیم",
  "بودند",
  "میشد",
  "نشد",
  "نشده",
  "نکردم",
  "نکردی",
  "نکرد",
  "نبود",
  "گفتم",
  "گفتی",
  "گفت",
  "گفتیم",
  "اگه",
  "اگر",
  "شاید",
  "احتمالا",
  "کاش",
  "کاشکی",
]);

/**
 * Returns true when the transcript addresses a person rather than the smart-home assistant.
 */
export function isLikelyHumanAddressedSpeech(transcript: string): boolean {
  const normalized = normalizePersianVoiceText(transcript);

  if (!normalized) return false;

  const tokens = normalized.split(" ");

  for (let i = 0; i < tokens.length; i++) {
    if (HUMAN_ADDRESSED_VOCATIVES.has(tokens[i])) {
      return true;
    }
  }

  return false;
}

/**
 * Returns true when conversation guard should ignore negated, conditional, or past-tense chatter.
 */
export function shouldIgnoreSpeechInConversationGuard(transcript: string): boolean {
  const normalized = normalizePersianVoiceText(transcript);

  if (!normalized) return true;

  if (isLikelyHumanAddressedSpeech(normalized)) return true;

  const tokens = normalized.split(" ");

  for (let i = 0; i < tokens.length; i++) {
    if (CONVERSATION_GUARD_BLOCKERS.has(tokens[i])) {
      return true;
    }
  }

  return false;
}
