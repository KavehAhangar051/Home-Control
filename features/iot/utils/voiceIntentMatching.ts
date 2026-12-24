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
  "کنین",
  "کنیم",
  "کردن",
  "بکن",
  "بکنی",
  "بکنید",
  "بکنین",
  "بکنیم",
  "میکنی",
  "میکنید",
  "میکنین",
  "بشه",
  "بشود",
  "شود",
  "شه",
  "میشه",
  "میشود",
  "بزن",
  "بزنی",
  "بزنید",
  "بزنین",
  "بده",
  "بدی",
  "بدید",
  "بدین",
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
  "میتونین",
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
  "پریشب",
  "پارسال",
  "قبلا",
  "یادمه",
  "میشد",
  "نشد",
  "نشده",
  "نکردم",
  "نکردی",
  "نکرد",
  "نبود",
  "اگه",
  "اگر",
  "شاید",
  "احتمالا",
  "فکر",
  "کاش",
  "کاشکی",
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
  ["روشنشو", true],
  ["روشنشون", true],
  ["فعال", true],
  ["فعاله", true],
  ["فعالش", true],
  ["فعالشه", true],
  ["وصل", true],
  ["وصلش", true],
  ["وصلشو", true],
  ["متصل", true],
  ["باز", true],
  ["بازش", true],
  ["بازشو", true],
  ["بازشون", true],
  ["خاموش", false],
  ["خاموشه", false],
  ["خاموشش", false],
  ["خاموششه", false],
  ["خاموششو", false],
  ["خاموششون", false],
  ["غیرفعال", false],
  ["غیرفعالش", false],
  ["غیرفعالشه", false],
  ["قطع", false],
  ["قطعش", false],
  ["قطعشو", false],
  ["بسته", false],
  ["ببند", false],
  ["ببندش", false],
  ["ببندشو", false],
  ["ببندشون", false],
  ["بستش", false],
]);

const GLUED_ACTION_SUFFIXES: readonly string[] = [
  "غیرفعال",
  "خاموش",
  "روشن",
  "ببند",
  "فعال",
  "وصل",
  "قطع",
  "بزن",
  "باز",
  "شود",
  "کن",
];

const GLUED_ACTION_PREFIXES: readonly string[] = [
  "غیرفعال",
  "خاموش",
  "روشن",
  "ببند",
  "فعال",
  "وصل",
  "قطع",
  "باز",
];

const PERSIAN_VOWEL_LETTERS = new Set(["ا", "و", "ی"]);

export interface VoiceWordSimilarityOptions {
  exact?: boolean;
}

/**
 * Compact core Persian command verbs, states, and polite connectors for Vosk dynamic grammar.
 * Generic room/device nouns are intentionally omitted so the FST stays focused on the user's
 * actual segments and commands (faster decoding and fewer false triggers).
 */
const BASE_VOSK_GRAMMAR_WORDS = [
  "روشن",
  "روشنش",
  "روشنشو",
  "روشنه",
  "خاموش",
  "خاموشش",
  "خاموششو",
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
  "کنین",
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
];

/**
 * High-signal Persian conversation-guard anchor words kept in Vosk grammar so human-addressed
 * or past-tense/negated room chatter is transcribed truthfully instead of collapsing to `[unk]`
 * and bypassing the conversation guard.
 */
const CONVERSATION_GUARD_GRAMMAR_ANCHORS = [
  "عزیزم",
  "مامان",
  "بابا",
  "داداش",
  "دیروز",
  "دیشب",
  "بود",
  "کردم",
  "شد",
  "اگه",
  "اگر",
  "شاید",
  "چرا",
  "مگه",
  "نزن",
  "نبند",
];

const VOICE_PHRASE_CACHE_LIMIT = 256;
const strictPhraseCache = new Map<string, string>();
const semanticPhraseCache = new Map<string, string>();
const foldedPhraseCache = new Map<string, string>();
const splitGluedCache = new Map<string, string>();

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

/** Compare spellings across matching modes without merging distinct semantic aliases. */
export function validateVoiceCommandPhrase(
  phrase: string,
  commands: readonly { id: string; phrase: string }[],
  editingId: string | null,
): "empty" | "duplicate" | null {
  const normalized = normalizeStrictVoicePhrase(phrase);

  if (!normalized) return "empty";

  const duplicate = commands.some(
    (cmd) => cmd.id !== editingId && normalizeStrictVoicePhrase(cmd.phrase) === normalized,
  );

  return duplicate ? "duplicate" : null;
}

/**
 * Folds colloquial Persian spoken stems into canonical written roots
 * (e.g. "آشپزخونه" -> "اشپزخانه", "خونه" -> "خانه", "پمپ/بمب" -> "بمب").
 */
function normalizeSemanticWord(word: string): string {
  let normalized = word;

  if (normalized === "خاب") {
    normalized = "خواب";
  } else if (normalized === "خونه" || normalized === "خون") {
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

/** Single-pass charCode homophone folding; equivalent to the seven chained Persian replace passes. */
function foldPersianWordLetters(word: string): string {
  let folded = "";

  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i);

    switch (code) {
      case 0x063a: // غ
        folded += "ق";
        break;
      case 0x0635: // ص
      case 0x062b: // ث
        folded += "س";
        break;
      case 0x0636: // ض
      case 0x0638: // ظ
      case 0x0630: // ذ
        folded += "ز";
        break;
      case 0x0637: // ط
        folded += "ت";
        break;
      case 0x062d: // ح
        folded += "ه";
        break;
      case 0x0639: // ع
      case 0x0621: // ء
      case 0x0626: // ئ
      case 0x0624: // ؤ
        folded += "ا";
        break;
      case 0x0698: // ژ
        folded += "ج";
        break;
      default:
        folded += word[i];
    }
  }

  return folded;
}

/**
 * Folds Persian homophones and common offline ASR acoustic confusions for fallback recovery.
 */
export function foldPersianPhoneticFallback(value: string): string {
  const cached = foldedPhraseCache.get(value);

  if (cached !== undefined) return cached;

  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) {
    if (value.length <= 128) {
      if (foldedPhraseCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
        foldedPhraseCache.clear();
      }

      foldedPhraseCache.set(value, "");
    }

    return "";
  }

  const words = strict.split(" ");
  const out: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const rawWord = words[i];

    if (!rawWord) continue;

    const semanticWord = normalizeSemanticWord(rawWord);
    const state = STATE_ALIASES.get(semanticWord);

    if (state !== undefined) {
      out.push(state ? "روشن" : "خاموش");
      continue;
    }

    out.push(foldPersianWordLetters(semanticWord));
  }

  const result = out.join(" ").trim();

  if (value.length <= 128) {
    if (foldedPhraseCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
      foldedPhraseCache.clear();
    }

    foldedPhraseCache.set(value, result);
  }

  return result;
}

/**
 * Builds a Persian consonant skeleton to recover vowel-dropped or vowel-shifted ASR words.
 */
export function buildConsonantSkeleton(word: string): string {
  const folded = foldPersianPhoneticFallback(word).replaceAll(" ", "");

  if (!folded) return "";

  if (folded.length <= 2) return folded;

  let skeleton = PERSIAN_VOWEL_LETTERS.has(folded[0]) ? "ا" : folded[0];

  for (let i = 1; i < folded.length; i++) {
    const ch = folded[i];

    if (PERSIAN_VOWEL_LETTERS.has(ch)) continue;

    if (skeleton[skeleton.length - 1] !== ch) {
      skeleton += ch;
    }
  }

  return skeleton.length >= 2 ? skeleton : folded;
}

/**
 * Splits glued Persian tokens where offline ASR omits spaces around action verbs.
 */
export function splitGluedPersianTokens(value: string): string {
  const cached = splitGluedCache.get(value);

  if (cached !== undefined) return cached;

  const strict = normalizeStrictVoicePhrase(value);

  if (!strict) {
    if (value.length <= 128) {
      if (splitGluedCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
        splitGluedCache.clear();
      }

      splitGluedCache.set(value, "");
    }

    return "";
  }

  const tokens = strict.split(" ");
  const output: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (!token) continue;

    if (token.length < 5) {
      output.push(token);
      continue;
    }

    let splitDone = false;

    for (let s = 0; s < GLUED_ACTION_SUFFIXES.length; s++) {
      const suffix = GLUED_ACTION_SUFFIXES[s];

      if (token.length > suffix.length + 1 && token.endsWith(suffix)) {
        const stem = token.slice(0, token.length - suffix.length);
        output.push(stem, suffix);
        splitDone = true;
        break;
      }
    }

    if (splitDone) continue;

    for (let p = 0; p < GLUED_ACTION_PREFIXES.length; p++) {
      const prefix = GLUED_ACTION_PREFIXES[p];

      if (token.length > prefix.length + 1 && token.startsWith(prefix)) {
        const rest = token.slice(prefix.length);
        output.push(prefix, rest);
        splitDone = true;
        break;
      }
    }

    if (!splitDone) {
      output.push(token);
    }
  }

  const result = output.join(" ").trim();

  if (value.length <= 128) {
    if (splitGluedCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
      splitGluedCache.clear();
    }

    splitGluedCache.set(value, result);
  }

  return result;
}

/**
 * Checks whether two Persian voice words match directly or via phonetic/consonant fallback.
 */
export function areVoiceWordsEquivalent(
  first: string,
  second: string,
  options?: VoiceWordSimilarityOptions,
): boolean {
  const a = normalizeStrictVoicePhrase(first);
  const b = normalizeStrictVoicePhrase(second);

  if (!a || !b) return false;

  if (a === b) return true;

  if (options?.exact) return false;

  const foldedA = foldPersianPhoneticFallback(a);
  const foldedB = foldPersianPhoneticFallback(b);

  if (foldedA && foldedB && foldedA === foldedB) {
    return true;
  }

  const minLen = Math.min(a.length, b.length);

  if (minLen >= 3 && Math.abs(a.length - b.length) <= 2) {
    const skeletonA = buildConsonantSkeleton(a);
    const skeletonB = buildConsonantSkeleton(b);

    if (skeletonA.length >= 3 && skeletonA === skeletonB) {
      return true;
    }
  }

  return false;
}

type CompoundVoiceTokenMatch =
  | { kind: "state"; state: boolean; stativeOnly: boolean; advance: number }
  | { kind: "filler"; advance: number }
  | { kind: "word"; token: string; advance: number };

function matchCompoundVoiceToken(
  words: readonly string[],
  index: number,
): CompoundVoiceTokenMatch | null {
  const word = words[index];
  const next = words[index + 1];

  if (!next) return null;

  if (word === "غیر" && next === "فعال") {
    return { kind: "state", state: false, stativeOnly: false, advance: 2 };
  }

  if (word === "بی" && next === "زحمت") {
    return { kind: "filler", advance: 2 };
  }

  if (word === "اشپز" && (next === "خانه" || next === "خونه" || next === "خون")) {
    return { kind: "word", token: "اشپزخانه", advance: 2 };
  }

  const third = words[index + 2];

  if (word === "اش" && next === "پز" && (third === "خانه" || third === "خونه" || third === "خون")) {
    return { kind: "word", token: "اشپزخانه", advance: 3 };
  }

  if (word === "در" && next === "وازه") {
    return { kind: "word", token: "دروازه", advance: 2 };
  }

  if (word === "پنج" && next === "ره") {
    return { kind: "word", token: "پنجره", advance: 2 };
  }

  if (word === "دست" && next === "شویی") {
    return { kind: "word", token: "دستشویی", advance: 2 };
  }

  if (
    word === "راه" &&
    next === "رو" &&
    (index + 2 >= words.length ||
      FILLER_WORDS.has(third) ||
      STATE_ALIASES.has(third) ||
      third === "غیر")
  ) {
    return { kind: "word", token: "راهرو", advance: 2 };
  }

  if (word === "رو" && (next === "شن" || next === "شنه" || next === "شنش" || next === "شنشو")) {
    return { kind: "state", state: true, stativeOnly: next === "شنه", advance: 2 };
  }

  if (word === "خا" && (next === "موش" || next === "موشه" || next === "موشش" || next === "موشو")) {
    return { kind: "state", state: false, stativeOnly: next === "موشه", advance: 2 };
  }

  return null;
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

    const compound = matchCompoundVoiceToken(words, i);

    if (compound) {
      i += compound.advance - 1;

      if (compound.kind === "state") {
        tokens.push(compound.state ? "روشن" : "خاموش");
      } else if (compound.kind === "word") {
        tokens.push(compound.token);
      }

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

    const compound = matchCompoundVoiceToken(words, i);

    if (compound) {
      i += compound.advance - 1;

      if (compound.kind === "state") {
        if (targetState !== null && targetState !== compound.state) {
          hasConflictingStates = true;
        }

        targetState = compound.state;

        if (compound.stativeOnly) {
          hasStativeStateWord = true;
        } else {
          hasActionableStateWord = true;
        }
      } else if (compound.kind === "word") {
        subjectWords.push(compound.token);
      }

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
  if (extractVoiceStateIntent(value).isStatusQuestion) {
    return true;
  }

  // Formal yes/no Persian questions the stem-based check misses because the state word
  // is actionable rather than stative-only: any question mark in the raw text, or a
  // leading interrogative token (this also covers endings like "روشن است؟").
  if (/[?؟]/.test(value)) {
    return true;
  }

  const strict = normalizeStrictVoicePhrase(value);
  const firstToken = strict.split(" ")[0];

  return firstToken === "ایا" || firstToken === "آیا";
}

/**
 * Returns true when an utterance contains affectionate, emotional, or family/interpersonal
 * address words indicating the speaker is talking to another person rather than the home.
 *
 * @public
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
 * Single-pass fast pre-filter for rejecting non-command speech before scanning custom
 * commands or segments: rejects emotional/human-addressed speech — unless the utterance
 * was opened by an explicit wake word (`wakeTriggered`), which proves the speaker
 * addressed the assistant — and, when `strictConversationGuard` is enabled, also rejects
 * past-tense stories, conditionals, negations, and status questions.
 */
export function shouldIgnoreConversationalSpeech(
  value: string,
  options?: { strictConversationGuard?: boolean; wakeTriggered?: boolean },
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

    if (HUMAN_ADDRESSED_WORDS.has(word) && !options?.wakeTriggered) return true;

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

    const compound = matchCompoundVoiceToken(rawWords, i);

    if (compound) {
      i += compound.advance - 1;

      if (compound.kind === "state") {
        stream.push({ kind: "state", state: compound.state, stativeOnly: compound.stativeOnly });
      } else if (compound.kind === "filler") {
        stream.push({ kind: "filler" });
      } else {
        stream.push({ kind: "word", token: compound.token });
      }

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

/**
 * Cleans Persian text for Vosk's lexicon while preserving Persian `آ` (`0x0622`), because
 * `vosk-model-small-fa-0.42` stores words such as `آشپزخانه`, `آب`, and `آینه` with `آ`.
 */
function cleanVoiceLexiconPhrase(raw: string): string {
  const len = raw.length;

  if (len === 0) return "";

  let out = "";
  let prevSpace = true;

  for (let i = 0; i < len; i++) {
    const code = raw.charCodeAt(i);

    if (code < 0x80) {
      if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) {
        out += raw[i];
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

    if (
      code === 0x200c ||
      code === 0x200d ||
      code === 0x060c ||
      code === 0x061b ||
      code === 0x061f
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

    if (code === 0x0629 || code === 0x06c0) {
      out += "ه";
      prevSpace = false;
      continue;
    }

    if (code === 0x0623 || code === 0x0625) {
      out += "ا";
      prevSpace = false;
      continue;
    }

    if (
      code === 0x0622 ||
      (code >= 0x0621 && code <= 0x063a) ||
      (code >= 0x0641 && code <= 0x0648) ||
      code === 0x067e ||
      code === 0x0686 ||
      code === 0x0698 ||
      code === 0x06a9 ||
      code === 0x06af ||
      code === 0x06cc
    ) {
      out += raw[i];
      prevSpace = false;
      continue;
    }

    if (!prevSpace) {
      out += " ";
      prevSpace = true;
    }
  }

  return prevSpace && out.length > 0 ? out.slice(0, -1) : out;
}

function addSingleFormGrammarVariants(target: Set<string>, cleaned: string): void {
  if (!cleaned) return;

  target.add(cleaned);

  const words = cleaned.split(" ");

  for (let i = 0; i < words.length; i++) {
    const word = words[i];

    if (!word) continue;

    target.add(word);

    if (word.endsWith("خانه")) {
      target.add(`${word.slice(0, -4)}خونه`);

      if (word.length > 4) {
        target.add(word.slice(0, -4));
        target.add("خانه");
        target.add("خونه");
      }
    } else if (word.endsWith("خونه")) {
      target.add(`${word.slice(0, -4)}خانه`);
    }
  }

  if (cleaned.includes("خانه")) {
    target.add(cleaned.replaceAll("خانه", "خونه"));
  } else if (cleaned.includes("خونه")) {
    target.add(cleaned.replaceAll("خونه", "خانه"));
  }
}

function addColloquialGrammarVariants(target: Set<string>, rawPhrase: string): string {
  const lexiconForm = cleanVoiceLexiconPhrase(rawPhrase);

  if (!lexiconForm) return "";

  addSingleFormGrammarVariants(target, lexiconForm);

  const strict = normalizeStrictVoicePhrase(rawPhrase);

  if (strict && strict !== lexiconForm) {
    addSingleFormGrammarVariants(target, strict);
  }

  return lexiconForm;
}

export interface VoskGrammarHintInput {
  macroNames?: readonly string[];
  segments?: ReadonlyArray<{ title: string; type?: string }>;
  groupNames?: ReadonlyArray<string>;
  voiceCommands?: ReadonlyArray<{ phrase: string }>;
  wakeWord?: string;
  maxEntries?: number;
}

interface VoskGrammarMemoEntry {
  segmentsRef: ReadonlyArray<{ title: string; type?: string }> | undefined;
  segmentsCount: number;
  groupsKey: string;
  commandsRef: ReadonlyArray<{ phrase: string }> | undefined;
  commandsCount: number;
  wakeWord: string;
  maxEntries: number;
  result: string[];
}

let lastVoskGrammarMemo: VoskGrammarMemoEntry | null = null;

/**
 * Generates a compact, deduplicated Persian phrase/word list for Vosk's dynamic grammar
 * mode, preserving Persian `آ` lexicon spellings, injecting high-value command bigrams and
 * conversation-guard anchors, and always ending with `"[unk]"` so out-of-vocabulary home
 * chatter is safely absorbed.
 */
export function buildVoiceGrammarHints(input: VoskGrammarHintInput): string[] {
  const maxEntries = Math.max(32, Math.min(320, input.maxEntries ?? 320));
  const wakeWord = input.wakeWord?.trim() ?? "";
  const segments = input.segments;
  const groupNames = input.groupNames;
  const voiceCommands = input.voiceCommands;
  const segmentsCount = segments?.length ?? 0;
  const groupsKey = JSON.stringify([groupNames, input.macroNames]);
  const commandsCount = voiceCommands?.length ?? 0;

  if (
    lastVoskGrammarMemo &&
    lastVoskGrammarMemo.segmentsRef === segments &&
    lastVoskGrammarMemo.segmentsCount === segmentsCount &&
    lastVoskGrammarMemo.groupsKey === groupsKey &&
    lastVoskGrammarMemo.commandsRef === voiceCommands &&
    lastVoskGrammarMemo.commandsCount === commandsCount &&
    lastVoskGrammarMemo.wakeWord === wakeWord &&
    lastVoskGrammarMemo.maxEntries === maxEntries
  ) {
    return lastVoskGrammarMemo.result.slice();
  }

  const phrases = new Set<string>();
  const controllableSegmentTitles: string[] = [];

  const wakeLexicon = wakeWord ? addColloquialGrammarVariants(phrases, wakeWord) : "";

  if (wakeLexicon.startsWith("هی ")) {
    const tail = wakeLexicon.slice(3);
    phrases.add(`ای ${tail}`);

    phrases.add(`های ${tail}`);

    if (tail.endsWith("خانه")) {
      phrases.add(`ای ${tail.slice(0, -4)}خونه`);
    }
  }

  if (!commandsCount) {
    for (const phrase of [
      "روشن کن",
      "خاموش کن",
      "روشنش کن",
      "خاموشش کن",
      "باز کن",
      "بازش کن",
      "ببند",
      "ببندش",
      "اجرا کن",
      "درصد",
      "صفر یک دو سه چهار پنج شش هفت هشت نه ده",
      "بیست سی چهل پنجاه شصت هفتاد هشتاد نود صد",
      "نکن",
      "نه",
    ])
      phrases.add(phrase);
  }

  for (const name of input.macroNames ?? []) addColloquialGrammarVariants(phrases, name);

  if (voiceCommands) {
    for (let i = 0; i < voiceCommands.length; i++) {
      addColloquialGrammarVariants(phrases, voiceCommands[i].phrase);
    }
  }

  if (segments) {
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];

      if (seg.type === "placeholder" || seg.type === "input" || seg.type === "analog_input") {
        continue;
      }

      const lexiconTitle = addColloquialGrammarVariants(phrases, seg.title);

      if (lexiconTitle) {
        controllableSegmentTitles.push(lexiconTitle);
      }
    }
  }

  if (groupNames) {
    const uniqueGroupNames = new Set(groupNames);

    for (const groupName of uniqueGroupNames) {
      const lexiconGroup = addColloquialGrammarVariants(phrases, groupName);

      if (lexiconGroup) controllableSegmentTitles.push(lexiconGroup);
    }
  }

  for (let i = 0; i < BASE_VOSK_GRAMMAR_WORDS.length; i++) {
    phrases.add(BASE_VOSK_GRAMMAR_WORDS[i]);
  }

  for (let i = 0; i < CONVERSATION_GUARD_GRAMMAR_ANCHORS.length; i++) {
    phrases.add(CONVERSATION_GUARD_GRAMMAR_ANCHORS[i]);
  }

  // Add compact "<segment> روشن کن" / "<segment> خاموش کن" & "<segment> روشن/خاموش" phrases
  // while headroom remains to boost Vosk's acoustic-language accuracy on real Persian commands.
  const limitWithoutUnk = maxEntries - 1;

  // Spend only spare capacity on wake transitions. Keep the vocabulary and [unk] ahead of them.
  if (wakeLexicon) {
    for (const command of voiceCommands ?? []) {
      if (phrases.size >= limitWithoutUnk) break;
      const phrase = cleanVoiceLexiconPhrase(command.phrase);

      if (phrase) phrases.add(`${wakeLexicon} ${phrase}`);
    }

    for (const title of controllableSegmentTitles) {
      if (phrases.size >= limitWithoutUnk) break;
      phrases.add(`${wakeLexicon} ${title}`);
    }
  }

  for (let i = 0; i < controllableSegmentTitles.length && phrases.size < limitWithoutUnk; i++) {
    const title = controllableSegmentTitles[i];
    phrases.add(`${title} روشن کن`);

    if (phrases.size < limitWithoutUnk) phrases.add(`${title} خاموش کن`);

    if (phrases.size < limitWithoutUnk) phrases.add(`${title} روشن`);

    if (phrases.size < limitWithoutUnk) phrases.add(`${title} خاموش`);
  }

  for (let i = 0; i < controllableSegmentTitles.length && phrases.size < limitWithoutUnk; i++) {
    const title = controllableSegmentTitles[i];
    phrases.add(`${title} رو روشن کن`);

    if (phrases.size < limitWithoutUnk) phrases.add(`${title} رو خاموش کن`);
  }

  const list = Array.from(phrases).slice(0, limitWithoutUnk);
  list.push("[unk]");

  lastVoskGrammarMemo = {
    segmentsRef: segments,
    segmentsCount,
    groupsKey,
    commandsRef: voiceCommands,
    commandsCount,
    wakeWord,
    maxEntries,
    result: list,
  };

  return list.slice();
}
