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
  // Neutral spoken connectors/politeness fillers in Persian home commands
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

/**
 * Affectionate, emotional, or interpersonal address terms indicating human-to-human speech
 * rather than a smart-home command (e.g. "عزیزم لامپ آشپزخونه رو روشن کن").
 */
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

/**
 * Past-tense, storytelling, conditional, and uncertainty markers that appear in casual
 * home conversation ("دیروز لامپ رو روشن کردم", "یادمه روشن بود", "اگه روشن شه خوبه")
 * rather than direct imperative home commands.
 */
const NON_ACTIONABLE_NARRATIVE_WORDS = new Set([
  "کردم",
  "کردی",
  "کرد",
  "کردیم",
  "کردن",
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
  "مونده",
  "موند",
  "گذاشتم",
  "گذاشتی",
  "زدم",
  "زدی",
  "میخواستم",
  "گفتم",
  "گفتی",
  "گفت",
  "گفتیم",
  "دیروز",
  "پریروز",
  "دیشب",
  "پارسال",
  "قبلا",
  "یادمه",
  "اگه",
  "اگر",
  "شاید",
  "احتمالا",
  "فکر",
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
  "نباشه",
  "نباشد",
  "لازم",
]);

const QUESTION_WORDS = new Set(["چرا", "مگه", "مگر", "ایا", "کی", "چطور", "کدوم", "کدام"]);

const STATIVE_ONLY_STATE_WORDS = new Set(["روشنه", "خاموشه", "فعاله"]);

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
  normalized = normalized.replace(/[\u064b-\u065f\u0670]/g, "");
  normalized = normalized.replace(
    /[يىكةۀأإآ]/g,
    (letter) => ARABIC_TO_PERSIAN.get(letter) ?? letter,
  );
  normalized = normalized.replace(/[\u200c\u200d]/g, " ");
  normalized = normalized.replace(/[^\p{L}\p{N}\s]/gu, " ");

  return normalized.replace(/\s+/g, " ").trim();
}

/**
 * Single-pass char-code normalizer for standard Persian/Arabic/ASCII voice phrases.
 * Falls back to full Unicode NFKC + regex pipeline only when rare combining/extended scripts appear.
 */
function normalizeStrictVoicePhraseUncached(value: string): string {
  const len = value.length;

  if (len === 0) return "";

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
 * Folds colloquial Persian spoken stems into canonical written roots
 * (e.g. "آشپزخونه" -> "اشپزخانه", "خونه" -> "خانه", "پمپ/بمب" -> "بمب").
 */
export function normalizeSemanticWord(word: string): string {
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

    // Merge "اتاق خواب" stays two words, while "بی زحمت" is stripped as filler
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

export interface ExtractedVoiceStateIntent {
  targetState: boolean | null;
  subject: string;
  /** True when the utterance looks like a question about current state ("چرا لامپ روشنه"). */
  isStatusQuestion?: boolean;
}

export function extractVoiceStateIntent(value: string): ExtractedVoiceStateIntent {
  const strict = normalizeStrictVoicePhrase(value);

  if (strict.length === 0) {
    return { targetState: null, subject: "" };
  }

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

/**
 * Returns true when an utterance contains affectionate, emotional, or family/interpersonal
 * address words indicating the speaker is talking to another person rather than the home.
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

/**
 * Returns true when an utterance contains past-tense, storytelling, or conditional markers
 * typical of casual conversation ("دیروز لامپ رو روشن کردم", "اگه روشن شه خوبه").
 */
export function isNonActionableNarrativeSpeech(value: string): boolean {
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
 * `strictConversationGuard` is enabled, also rejects past-tense stories, conditionals,
 * negations, and status questions.
 */
export function shouldIgnoreConversationalSpeech(
  value: string,
  options?: { strictConversationGuard?: boolean },
): boolean {
  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) return true;

  const words = strict.split(" ");
  const strictGuard = options?.strictConversationGuard ?? true;
  let hasQuestion = false;
  let hasStative = false;
  let hasActionable = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];

    if (!word) continue;

    if (HUMAN_ADDRESSED_WORDS.has(word)) return true;

    if (!strictGuard) continue;

    if (NEGATION_WORDS.has(word) || NON_ACTIONABLE_NARRATIVE_WORDS.has(word)) {
      return true;
    }

    if (QUESTION_WORDS.has(word)) {
      hasQuestion = true;
      continue;
    }

    if (STATE_ALIASES.has(word)) {
      if (STATIVE_ONLY_STATE_WORDS.has(word)) {
        hasStative = true;
      } else {
        hasActionable = true;
      }
    }
  }

  return strictGuard && hasQuestion && hasStative && !hasActionable;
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

  // Build normalized stream with indices preserved so negation & questions stay local to each clause.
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

    // Skip if negated immediately before or within 2 tokens after the state word ("روشن نکن", "نکن روشن")
    let negated = false;

    for (let j = Math.max(0, i - 2); j <= Math.min(stream.length - 1, i + 2); j++) {
      if (stream[j].kind === "negation") {
        negated = true;
        break;
      }
    }

    if (negated) continue;

    // Skip pure status questions ("چرا لامپ روشنه")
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

    // Collect up to 5 meaningful tokens before the state word and up to 4 after it (stopping at another state word).
    const beforeTokens: string[] = [];

    for (let j = i - 1; j >= 0 && beforeTokens.length < 5; j--) {
      if (stream[j].kind === "state") break;

      if (stream[j].kind === "word") {
        beforeTokens.unshift((stream[j] as { kind: "word"; token: string }).token);
      }
    }

    const afterTokens: string[] = [];

    for (let j = i + 1; j < stream.length && afterTokens.length < 4; j++) {
      if (stream[j].kind === "state") break;

      if (stream[j].kind === "word") {
        afterTokens.push((stream[j] as { kind: "word"; token: string }).token);
      }
    }

    // Prefer pre-verb subject (standard Persian SOV: "لامپ آشپزخانه روشن کن"), then post-verb ("خاموش کن لامپ آشپزخانه")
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
