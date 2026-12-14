const ARABIC_TO_PERSIAN = new Map<string, string>([
  ["ي", "ی"],
  ["ى", "ی"],
  ["ك", "ک"],
  ["ة", "ه"],
  ["ۀ", "ه"],
  ["أ", "ا"],
  ["إ", "ا"],
  ["آ", "ا"],
]);

const FILLER_WORDS = new Set([
  "لطفا",
  "لطفاً",
  "رو",
  "را",
  "کن",
  "کنی",
  "کنید",
  "کنیم",
  "کردن",
  "بکن",
  "بکنی",
  "بکنید",
  "بکنیم",
  "میکنی",
  "میکنید",
  "بشه",
  "بشود",
  "شود",
  "شه",
  "میشه",
  "میشود",
  "بزن",
  "بزنی",
  "بزنید",
  "بده",
  "بدی",
  "بدید",
  "گردد",
  "گرد",
  // Natural colloquial / affectionate fillers common in Persian home speech
  "عزیزم",
  "عزیز",
  "عزیزیم",
  "جان",
  "جانم",
  "قربونت",
  "فدات",
  "بیزحمت",
  "زحمت",
  "یه",
  "یک",
  "لحظه",
  "دقیقه",
  "دیگه",
  "دیگر",
  "بیا",
  "بریم",
  "میتونی",
  "میتونید",
  "میگم",
  "بگو",
  "حالا",
  "الان",
  "فقط",
  "سریع",
  "فوری",
  "زود",
  "مرسی",
  "ممنون",
  "ممنونم",
  "باشه",
  "اوکی",
  "داداش",
  "مامان",
  "بابا",
  "خانم",
  "اقا",
  "سلام",
  "هی",
  "ببخشید",
  "واسه",
  "برای",
  "از",
  "تو",
  "توی",
  "در",
  "به",
  "این",
  "اون",
  "ان",
  "هم",
  "که",
  "و",
]);

const NEGATION_WORDS = new Set([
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
]);

const QUESTION_WORDS = new Set(["چرا", "مگه", "مگر", "ایا", "کی", "چطور", "کدوم", "کدام"]);

const STATIVE_ONLY_STATE_WORDS = new Set(["روشنه", "خاموشه", "فعاله"]);

const HUMAN_ADDRESSED_WORDS = new Set([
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

const NON_ACTIONABLE_NARRATIVE_WORDS = new Set([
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

const STATE_ALIASES = new Map<string, boolean>([
  ["روشن", true],
  ["روشنه", true],
  ["روشنش", true],
  ["روشنشه", true],
  ["فعال", true],
  ["فعاله", true],
  ["فعالش", true],
  ["وصل", true],
  ["وصلش", true],
  ["متصل", true],
  ["باز", true],
  ["بازش", true],
  ["خاموش", false],
  ["خاموشه", false],
  ["خاموشش", false],
  ["خاموششه", false],
  ["غیرفعال", false],
  ["قطع", false],
  ["قطعش", false],
  ["بسته", false],
  ["ببند", false],
  ["ببندش", false],
  ["بستش", false],
]);

const BASE_VOSK_GRAMMAR_WORDS = [
  "روشن",
  "روشنش",
  "روشنه",
  "خاموش",
  "خاموشش",
  "خاموشه",
  "فعال",
  "غیرفعال",
  "وصل",
  "قطع",
  "باز",
  "بسته",
  "ببند",
  "ببندش",
  "کن",
  "کنی",
  "کنید",
  "بکن",
  "میکنی",
  "بشه",
  "بشود",
  "شود",
  "شه",
  "میشه",
  "بزن",
  "نکن",
  "نشه",
  "نشود",
  "رو",
  "را",
  "لطفا",
  "عزیزم",
  "یه",
  "لحظه",
  "دیگه",
  "بیا",
  "همه",
  "لامپ",
  "چراغ",
  "کولر",
  "پرده",
  "پمپ",
  "فن",
  "بخاری",
  "پریز",
  "تلویزیون",
  "اتاق",
  "آشپزخانه",
  "آشپزخونه",
  "پذیرایی",
  "سالن",
  "حال",
  "حیاط",
  "راهرو",
  "پارکینگ",
];

const ASR_CONFUSION_WORDS = new Map<string, string>([
  ["خامش", "خاموش"],
  ["خامشه", "خاموشه"],
  ["خامشش", "خاموشش"],
  ["روش", "روشن"],
  ["اشپرخانه", "اشپزخانه"],
  ["اشپرخونه", "اشپزخانه"],
  ["چراق", "چراغ"],
  ["اتاغ", "اتاق"],
  ["لامب", "لامپ"],
  ["بمب", "پمپ"],
  ["برده", "پرده"],
  ["بریز", "پریز"],
  ["بارکینگ", "پارکینگ"],
]);

const VOICE_PHRASE_CACHE_LIMIT = 256;
const strictPhraseCache = new Map<string, string>();
const semanticPhraseCache = new Map<string, string>();

function normalizeDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const code = digit.charCodeAt(0);

    return String.fromCharCode(code >= 0x06f0 ? code - 0x06f0 + 48 : code - 0x0660 + 48);
  });
}

function normalizeStrictVoicePhraseFallback(value: string): string {
  let normalized = normalizeDigits(value.normalize("NFKC").toLowerCase());
  normalized = normalized.replace(/[\u064B-\u065F\u0670]/g, "");
  normalized = normalized.replace(/[يىكةۀأإآ]/g, (letter) => ARABIC_TO_PERSIAN.get(letter) ?? letter);
  normalized = normalized.replace(/[\u200c\u200d]/g, " ");
  normalized = normalized.replace(/[^\p{L}\p{N}\s]/gu, " ");

  return normalized.replace(/\s+/g, " ").trim();
}

function normalizeStrictVoicePhraseUncached(value: string): string {
  const len = value.length;
  let out = "";
  let prevSpace = true;

  for (let i = 0; i < len; i++) {
    const code = value.charCodeAt(i);

    if (code < 0x80) {
      if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) {
        out += value[i];
        prevSpace = false;
      } else if (code >= 65 && code <= 90) {
        out += String.fromCharCode(code + 32);
        prevSpace = false;
      } else if (!prevSpace) {
        out += " ";
        prevSpace = true;
      }

      continue;
    }

    if (code === 0x200c || code === 0x200d) {
      if (!prevSpace) {
        out += " ";
        prevSpace = true;
      }

      continue;
    }

    if (code >= 0x0621 && code <= 0x06ff && code !== 0x06c0) {
      if ((code >= 0x064b && code <= 0x065f) || code === 0x0670) {
        continue;
      }

      if (code >= 0x06f0 && code <= 0x06f9) {
        out += String.fromCharCode(code - 0x06f0 + 48);
        prevSpace = false;
        continue;
      }

      if (code >= 0x0660 && code <= 0x0669) {
        out += String.fromCharCode(code - 0x0660 + 48);
        prevSpace = false;
        continue;
      }

      if (code === 0x064a || code === 0x0649) {
        out += "ی";
        prevSpace = false;
        continue;
      }

      if (code === 0x0643) {
        out += "ک";
        prevSpace = false;
        continue;
      }

      if (code === 0x0629) {
        out += "ه";
        prevSpace = false;
        continue;
      }

      if (code === 0x0623 || code === 0x0625 || code === 0x0622) {
        out += "ا";
        prevSpace = false;
        continue;
      }

      if (
        (code >= 0x0621 && code <= 0x063a) ||
        (code >= 0x0641 && code <= 0x0648) ||
        code === 0x067e ||
        code === 0x0686 ||
        code === 0x0698 ||
        code === 0x06a9 ||
        code === 0x06af ||
        code === 0x06cc
      ) {
        out += value[i];
        prevSpace = false;
        continue;
      }

      if (code === 0x060c || code === 0x061b || code === 0x061f) {
        if (!prevSpace) {
          out += " ";
          prevSpace = true;
        }

        continue;
      }
    }

    return normalizeStrictVoicePhraseFallback(value);
  }

  return prevSpace && out.length > 0 ? out.slice(0, -1) : out;
}

export function normalizeStrictVoicePhrase(value: string): string {
  if (value.length === 0) return "";

  const cached = strictPhraseCache.get(value);

  if (cached !== undefined) return cached;

  const result = normalizeStrictVoicePhraseUncached(value);

  if (value.length <= 128) {
    if (strictPhraseCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
      strictPhraseCache.clear();
    }

    strictPhraseCache.set(value, result);
  }

  return result;
}

/**
 * Normalizes common offline Persian ASR acoustic and orthographic confusions
 * (e.g. "لامب" -> "لامپ", "چراق" -> "چراغ", "خامش" -> "خاموش", "اشپرخانه" -> "اشپزخانه")
 * for the fallback recovery pass without weakening primary exact/semantic matching.
 */
export function normalizePersianAsrConfusion(value: string): string {
  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) return "";

  const words = strict.split(" ");
  const repaired: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];

    if (!word) continue;

    if (word === "اشپز" && (words[i + 1] === "خانه" || words[i + 1] === "خونه")) {
      repaired.push("اشپزخانه");
      i++;
      continue;
    }

    if (word === "اش" && words[i + 1] === "پر" && (words[i + 2] === "خانه" || words[i + 2] === "خونه")) {
      repaired.push("اشپزخانه");
      i += 2;
      continue;
    }

    let token = ASR_CONFUSION_WORDS.get(word) ?? word;

    if (token === "خونه" || token === "خون") {
      token = "خانه";
    } else if (token.endsWith("خونه") && token.length > 4) {
      token = `${token.slice(0, -4)}خانه`;
    } else if (token.endsWith("خون") && token.length >= 6) {
      token = `${token.slice(0, -3)}خانه`;
    }

    // Fold unvoiced/voiced bilabial and uvular stop slips (پ/ب, غ/ق) across words.
    token = token.replaceAll("پ", "ب").replaceAll("غ", "ق");
    repaired.push(token);
  }

  return repaired.join(" ");
}

/**
 * Folds colloquial Persian spoken stems into canonical written roots
 * (e.g. "آشپزخونه" -> "اشپزخانه", "خونه" -> "خانه", "پمپ/بمب" -> "بمب").
 */
function normalizeSemanticWord(word: string): string {
  let normalized = word;

  if (normalized === "خونه" || normalized === "خون") {
    normalized = "خانه";
  } else if (normalized.endsWith("خونه") && normalized.length > 4) {
    normalized = `${normalized.slice(0, -4)}خانه`;
  } else if (normalized.endsWith("خون") && normalized.length >= 6) {
    normalized = `${normalized.slice(0, -3)}خانه`;
  }

  // Persian ASR commonly confuses پ/ب in very short words such as پمپ/بمب and لامپ/لامب.
  if (normalized.length <= 4 && normalized.indexOf("پ") !== -1) {
    normalized = normalized.replaceAll("پ", "ب");
  }

  return normalized;
}

/**
 * Produces ordered canonical tokens from a spoken Persian phrase after stripping
 * colloquial/affectionate fillers and normalizing state words ("روشن" / "خاموش").
 */
export function extractOrderedSemanticTokens(value: string): string[] {
  const strict = normalizeStrictVoicePhrase(value);

  if (strict.length === 0) return [];

  const words = strict.split(" ");
  const tokens: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];

    if (!word) continue;

    if (word === "غیر" && words[i + 1] === "فعال") {
      tokens.push("خاموش");
      i++;
      continue;
    }

    // Merge frequent Vosk split "اشپز خانه" / "اشپز خونه" -> "اشپزخانه"
    if (word === "اشپز" && (words[i + 1] === "خانه" || words[i + 1] === "خونه")) {
      tokens.push("اشپزخانه");
      i++;
      continue;
    }

    // "بی زحمت" is stripped as filler
    if (word === "بی" && words[i + 1] === "زحمت") {
      i++;
      continue;
    }

    if (FILLER_WORDS.has(word)) continue;

    const state = STATE_ALIASES.get(word);
    tokens.push(state === undefined ? normalizeSemanticWord(word) : state ? "روشن" : "خاموش");
  }

  return tokens;
}

export function normalizeSemanticVoicePhrase(value: string): string {
  if (value.length === 0) return "";

  const cached = semanticPhraseCache.get(value);

  if (cached !== undefined) return cached;

  const canonicalWords = extractOrderedSemanticTokens(value);

  if (canonicalWords.length > 1) {
    canonicalWords.sort();
  }

  const result = canonicalWords.join(" ");

  if (value.length <= 128) {
    if (semanticPhraseCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
      semanticPhraseCache.clear();
    }

    semanticPhraseCache.set(value, result);
  }

  return result;
}

export function isVoicePhraseNegated(value: string): boolean {
  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) return false;

  const words = strict.split(" ");

  for (let i = 0; i < words.length; i++) {
    if (NEGATION_WORDS.has(words[i])) return true;
  }

  return false;
}

/**
 * Returns true when an utterance directly addresses a person/family member
 * ("لامپ آشپزخونه رو روشن عزیزم", "بابا کولر رو بزن"), used as a hard guard
 * against accidental home conversation triggers when strict conversation guard is enabled.
 */
export function isHumanAddressedSpeech(value: string): boolean {
  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) return false;

  const words = strict.split(" ");

  for (let i = 0; i < words.length; i++) {
    if (HUMAN_ADDRESSED_WORDS.has(words[i])) return true;
  }

  return false;
}

function isNonActionableNarrativeSpeech(value: string): boolean {
  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) return false;

  const words = strict.split(" ");

  for (let i = 0; i < words.length; i++) {
    if (NON_ACTIONABLE_NARRATIVE_WORDS.has(words[i])) return true;
  }

  return false;
}

/**
 * Single-pass fast pre-filter for rejecting non-command speech before scanning custom
 * commands or segments: always rejects emotional/human-addressed speech and, when
 * `strictConversationGuard` is enabled, also rejects past-tense/conditional storytelling.
 */
export function shouldIgnoreConversationalSpeech(
  value: string,
  strictConversationGuard = false,
): boolean {
  if (isHumanAddressedSpeech(value)) return true;

  if (strictConversationGuard && isNonActionableNarrativeSpeech(value)) return true;

  return false;
}

export interface ExtractedVoiceStateIntent {
  targetState: boolean | null;
  subject: string;
  /** True when the utterance looks like a question about current state ("چرا لامپ روشنه"). */
  isStatusQuestion?: boolean;
}

export function extractVoiceStateIntent(value: string): ExtractedVoiceStateIntent {
  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) return { targetState: null, subject: "" };

  const words = strict.split(" ");
  const subjectWords: string[] = [];
  let targetState: boolean | null = null;
  let hasConflictingStates = false;
  let hasQuestionWord = false;
  let hasActionableStateWord = false;
  let hasStativeStateWord = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];

    if (!word) continue;

    if (NEGATION_WORDS.has(word)) {
      return { targetState: null, subject: "" };
    }

    if (QUESTION_WORDS.has(word)) {
      hasQuestionWord = true;
      continue;
    }

    if (word === "غیر" && words[i + 1] === "فعال") {
      if (targetState === true) {
        hasConflictingStates = true;
      }

      targetState = false;
      hasActionableStateWord = true;
      i++;
      continue;
    }

    if (word === "بی" && words[i + 1] === "زحمت") {
      i++;
      continue;
    }

    if (word === "اشپز" && (words[i + 1] === "خانه" || words[i + 1] === "خونه")) {
      subjectWords.push("اشپزخانه");
      i++;
      continue;
    }

    const state = STATE_ALIASES.get(word);

    if (state !== undefined) {
      if (targetState !== null && targetState !== state) {
        hasConflictingStates = true;
      }

      targetState = state;

      if (STATIVE_ONLY_STATE_WORDS.has(word)) {
        hasStativeStateWord = true;
      } else {
        hasActionableStateWord = true;
      }

      continue;
    }

    if (!FILLER_WORDS.has(word)) {
      subjectWords.push(normalizeSemanticWord(word));
    }
  }

  const isStatusQuestion = hasQuestionWord && hasStativeStateWord && !hasActionableStateWord;

  return {
    targetState: hasConflictingStates || isStatusQuestion ? null : targetState,
    subject: subjectWords.join(" "),
    isStatusQuestion,
  };
}

export function isVoiceStatusQuestion(value: string): boolean {
  return Boolean(extractVoiceStateIntent(value).isStatusQuestion);
}

export interface ConversationalStateClause {
  targetState: boolean;
  /** Non-filler tokens immediately surrounding the action word (for fuzzy segment lookup). */
  subjectTokens: string[];
  subjectText: string;
}

/**
 * Extracts one or more actionable state clauses from a longer casual Persian sentence
 * (e.g. "بیا عزیزم قبل از شام لامپ آشپزخونه رو روشن کن مرسی" -> targetState: true,
 * subjectTokens around "روشن": ["قبل", "شام", "لامپ", "اشپزخانه"]).
 */
export function extractConversationalStateClauses(value: string): ConversationalStateClause[] {
  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) return [];

  const rawWords = strict.split(" ").filter(Boolean);

  if (rawWords.length === 0) return [];

  type StreamEntry =
    | { kind: "state"; state: boolean; stativeOnly: boolean }
    | { kind: "negation" }
    | { kind: "question" }
    | { kind: "filler" }
    | { kind: "word"; token: string };

  const stream: StreamEntry[] = [];

  for (let i = 0; i < rawWords.length; i++) {
    const word = rawWords[i];

    if (NEGATION_WORDS.has(word)) {
      stream.push({ kind: "negation" });
      continue;
    }

    if (QUESTION_WORDS.has(word)) {
      stream.push({ kind: "question" });
      continue;
    }

    if (word === "غیر" && rawWords[i + 1] === "فعال") {
      stream.push({ kind: "state", state: false, stativeOnly: false });
      i++;
      continue;
    }

    if (word === "بی" && rawWords[i + 1] === "زحمت") {
      stream.push({ kind: "filler" });
      i++;
      continue;
    }

    if (word === "اشپز" && (rawWords[i + 1] === "خانه" || rawWords[i + 1] === "خونه")) {
      stream.push({ kind: "word", token: "اشپزخانه" });
      i++;
      continue;
    }

    const state = STATE_ALIASES.get(word);

    if (state !== undefined) {
      stream.push({ kind: "state", state, stativeOnly: STATIVE_ONLY_STATE_WORDS.has(word) });
      continue;
    }

    if (FILLER_WORDS.has(word)) {
      stream.push({ kind: "filler" });
      continue;
    }

    stream.push({ kind: "word", token: normalizeSemanticWord(word) });
  }

  const clauses: ConversationalStateClause[] = [];

  for (let i = 0; i < stream.length; i++) {
    const entry = stream[i];

    if (entry.kind !== "state") continue;

    let negated = false;

    for (let j = Math.max(0, i - 2); j <= Math.min(stream.length - 1, i + 2); j++) {
      if (stream[j].kind === "negation") {
        negated = true;
        break;
      }
    }

    if (negated) continue;

    if (entry.stativeOnly) {
      let asked = false;

      for (let j = Math.max(0, i - 5); j < i; j++) {
        if (stream[j].kind === "question") {
          asked = true;
          break;
        }
      }

      if (asked) continue;
    }

    const beforeTokens: string[] = [];

    for (let j = i - 1; j >= 0 && beforeTokens.length < 5; j--) {
      const item = stream[j];

      if (item.kind === "state") break;

      if (item.kind === "word") {
        beforeTokens.unshift(item.token);
      }
    }

    const afterTokens: string[] = [];

    for (let j = i + 1; j < stream.length && afterTokens.length < 4; j++) {
      const item = stream[j];

      if (item.kind === "state") break;

      if (item.kind === "word") {
        afterTokens.push(item.token);
      }
    }

    if (beforeTokens.length > 0) {
      clauses.push({
        targetState: entry.state,
        subjectTokens: beforeTokens,
        subjectText: beforeTokens.join(" "),
      });
    }

    if (afterTokens.length > 0) {
      clauses.push({
        targetState: entry.state,
        subjectTokens: afterTokens,
        subjectText: afterTokens.join(" "),
      });
    }
  }

  return clauses;
}

/**
 * Selects the strongest command-bearing hypothesis from N-best ASR candidates
 * (such as Vosk top-3 alternatives or Web Speech N-best results), scoring explicit
 * state intents and clean subjects higher than fragmented or `[unk]`-heavy outputs.
 */
export function extractBestVoiceCommandCandidate(candidates: ReadonlyArray<string>): string {
  let bestCandidate = "";
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < candidates.length; i++) {
    const cleaned = (candidates[i] ?? "").replace(/\[unk\]/g, " ").replace(/\s+/g, " ").trim();

    if (!cleaned) continue;

    if (!bestCandidate) {
      bestCandidate = cleaned;
    }

    let score = i === 0 ? 4 : 0;
    const repaired = normalizePersianAsrConfusion(cleaned);

    if (!repaired) continue;

    if (isVoicePhraseNegated(cleaned) || isVoiceStatusQuestion(cleaned)) {
      score -= 12;
    }

    const directIntent = extractVoiceStateIntent(cleaned);
    const repairedIntent =
      directIntent.targetState !== null ? directIntent : extractVoiceStateIntent(repaired);

    if (repairedIntent.targetState !== null) {
      score += 14;

      if (repairedIntent.subject.length > 0) {
        score += 8;
      }
    } else if (extractConversationalStateClauses(repaired).length > 0) {
      score += 10;
    }

    const tokenCount = repaired.split(" ").filter(Boolean).length;

    if (tokenCount >= 2 && tokenCount <= 8) {
      score += 3;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = cleaned;
    }
  }

  return bestCandidate;
}

function addColloquialGrammarVariants(target: Set<string>, rawPhrase: string): void {
  const strict = normalizeStrictVoicePhrase(rawPhrase);

  if (!strict) return;

  target.add(strict);

  const words = strict.split(" ").filter(Boolean);

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    target.add(word);

    if (word.endsWith("خانه")) {
      const colloquial = `${word.slice(0, -4)}خونه`;
      target.add(colloquial);

      if (word.length > 4) {
        const prefix = word.slice(0, -4);
        target.add(prefix);
        target.add("خانه");
        target.add("خونه");
      }
    } else if (word.endsWith("خونه")) {
      const formal = `${word.slice(0, -4)}خانه`;
      target.add(formal);
    }
  }

  if (strict.includes("خانه")) {
    target.add(strict.replaceAll("خانه", "خونه"));
  } else if (strict.includes("خونه")) {
    target.add(strict.replaceAll("خونه", "خانه"));
  }
}

export interface VoskGrammarHintInput {
  segments?: ReadonlyArray<{ title: string; type?: string }>;
  voiceCommands?: ReadonlyArray<{ phrase: string }>;
  wakeWord?: string;
  maxEntries?: number;
}

/**
 * Generates a compact, deduplicated Persian phrase/word list for Vosk's dynamic grammar
 * mode, always ending with `"[unk]"` so out-of-vocabulary home chatter is safely absorbed.
 */
export function buildVoskGrammarHints(input: VoskGrammarHintInput): string[] {
  const maxEntries = Math.max(32, Math.min(300, input.maxEntries ?? 220));
  const phrases = new Set<string>();

  if (input.wakeWord?.trim()) {
    addColloquialGrammarVariants(phrases, input.wakeWord);
  }

  const voiceCommands = input.voiceCommands ?? [];

  for (let i = 0; i < voiceCommands.length; i++) {
    addColloquialGrammarVariants(phrases, voiceCommands[i].phrase);
  }

  const segments = input.segments ?? [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    if (seg.type === "placeholder" || seg.type === "input" || seg.type === "analog_input") {
      continue;
    }

    addColloquialGrammarVariants(phrases, seg.title);
  }

  for (let i = 0; i < BASE_VOSK_GRAMMAR_WORDS.length; i++) {
    phrases.add(BASE_VOSK_GRAMMAR_WORDS[i]);
  }

  const list = Array.from(phrases).slice(0, maxEntries - 1);
  list.push("[unk]");

  return list;
}
