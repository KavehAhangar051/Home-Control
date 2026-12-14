export const VOICE_COMMAND_MAX_LENGTH = 96;

export interface VoiceCommandValidationResult {
  valid: boolean;
  reason?: "empty" | "too_long" | "no_letters";
}

export interface VoiceWordSimilarityOptions {
  exact?: boolean;
}

const POLITE_PREFIX_PATTERN =
  /^(?:لطفا|لطفاً|بی\s*زحمت|میشه|می\s*شه|میشود|می\s*شود|میتونی|می\s*تونی|میتونید|می\s*تونید|خواهشا|خواهشاً|اگه\s*میشه|اگر\s*میشه|اگر\s*می\s*شود|سلام|ببخشید)\s+/u;

const POLITE_SUFFIX_PATTERN =
  /\s+(?:لطفا|لطفاً|ممنون|مرسی|سپاس|تشکر|باشه|دیگه|دیگر|الان|زود|سریع|فوری|خواهشا|خواهشاً|بی\s*زحمت)$/u;

const STEM_EQUIVALENT_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["روشن", "روشنش"],
  ["روشن", "روشنشو"],
  ["روشن", "روشنشون"],
  ["روشن", "روشنه"],
  ["روشن", "روشنشه"],
  ["خاموش", "خاموشش"],
  ["خاموش", "خاموششو"],
  ["خاموش", "خاموششون"],
  ["خاموش", "خاموشه"],
  ["خاموش", "خاموششه"],
  ["باز", "بازش"],
  ["باز", "بازشو"],
  ["باز", "بازشه"],
  ["بسته", "ببند"],
  ["بسته", "ببندش"],
  ["فعال", "فعالش"],
  ["غیرفعال", "غیرفعالش"],
  ["وصل", "وصلش"],
  ["قطع", "قطعش"],
  ["کن", "کنی"],
  ["کن", "کنید"],
  ["کن", "کنین"],
  ["کن", "بکن"],
  ["کن", "بکنی"],
  ["کن", "بکنید"],
  ["کن", "بکنین"],
  ["شود", "بشه"],
  ["شود", "بشود"],
  ["شود", "شه"],
  ["شود", "میشه"],
  ["شود", "میشود"],
  ["بزن", "بزنی"],
  ["بزن", "بزنید"],
  ["بزن", "بزنین"],
];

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

/**
 * Normalizes Persian/Arabic characters, punctuation, and digits for voice matching.
 */
export function normalizePersianVoiceText(text: string): string {
  if (!text) return "";

  return text
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[\u0629\u06C0]/g, "ه")
    .replace(/[\u0623\u0625\u0622]/g, "ا")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[\u200C\u200D\u00A0]/g, " ")
    .replace(/[.,!?؟،؛:()[\]{}"'«»\-_/\\]+/g, " ")
    .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1728))
    .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1584))
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Applies semantic normalization for Persian colloquialisms, plural suffixes, and wake connectors.
 */
export function normalizeSemanticVoicePhrase(text: string): string {
  const normalized = normalizePersianVoiceText(text);

  if (!normalized) return "";

  const words = normalized.split(" ");
  const out: string[] = [];

  for (let i = 0; i < words.length; i++) {
    let word = words[i];

    if ((word === "ی" || word === "و") && i === 0 && words.length > 1) {
      continue;
    }

    if (word === "خونه" || word === "خون") {
      word = "خانه";
    } else if (word.endsWith("خونه") && word.length > 4) {
      word = `${word.slice(0, -4)}خانه`;
    } else if (word.endsWith("ها") && word.length > 4) {
      word = word.slice(0, -2);
    } else if (word.endsWith("های") && word.length > 5) {
      word = word.slice(0, -3);
    }

    out.push(word);
  }

  return out.join(" ").trim();
}

/**
 * Folds Persian homophones and common offline ASR acoustic confusions for fallback recovery.
 */
export function foldPersianPhoneticFallback(text: string): string {
  const semantic = normalizeSemanticVoicePhrase(text);

  if (!semantic) return "";

  const words = semantic.split(" ");
  const foldedWords: string[] = [];

  for (let i = 0; i < words.length; i++) {
    let word = words[i]
      .replace(/غ/g, "ق")
      .replace(/[صث]/g, "س")
      .replace(/[ضظذ]/g, "ز")
      .replace(/ط/g, "ت")
      .replace(/ح/g, "ه")
      .replace(/[عءئؤ]/g, "ا")
      .replace(/ژ/g, "ج");

    for (let p = 0; p < STEM_EQUIVALENT_PAIRS.length; p++) {
      const [canonical, variant] = STEM_EQUIVALENT_PAIRS[p];

      if (word === variant) {
        word = canonical;
        break;
      }
    }

    foldedWords.push(word);
  }

  return foldedWords.join(" ").trim();
}

/**
 * Builds a Persian consonant skeleton to recover vowel-dropped or vowel-shifted ASR words.
 */
export function buildConsonantSkeleton(word: string): string {
  const folded = foldPersianPhoneticFallback(word).replace(/\s+/g, "");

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
export function splitGluedPersianTokens(text: string): string {
  const normalized = normalizePersianVoiceText(text);

  if (!normalized) return "";

  const tokens = normalized.split(" ");
  const output: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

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

  return output.join(" ").trim();
}

function damerauLevenshteinDistance(first: string, second: string): number {
  const lenA = first.length;
  const lenB = second.length;

  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const matrix: number[][] = [];

  for (let i = 0; i <= lenA; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= lenB; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= lenA; i++) {
    for (let j = 1; j <= lenB; j++) {
      const cost = first[i - 1] === second[j - 1] ? 0 : 1;
      let best = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );

      if (i > 1 && j > 1 && first[i - 1] === second[j - 2] && first[i - 2] === second[j - 1]) {
        best = Math.min(best, matrix[i - 2][j - 2] + 1);
      }

      matrix[i][j] = best;
    }
  }

  return matrix[lenA][lenB];
}

/**
 * Checks whether two Persian voice tokens are equivalent directly or via phonetic fallback.
 */
export function areVoiceWordsEquivalent(
  first: string,
  second: string,
  options?: VoiceWordSimilarityOptions,
): boolean {
  const a = normalizeSemanticVoicePhrase(first);
  const b = normalizeSemanticVoicePhrase(second);

  if (!a || !b) return false;
  if (a === b) return true;

  if (options?.exact) return false;

  for (let i = 0; i < STEM_EQUIVALENT_PAIRS.length; i++) {
    const [left, right] = STEM_EQUIVALENT_PAIRS[i];

    if ((a === left && b === right) || (a === right && b === left)) {
      return true;
    }
  }

  const maxLen = Math.max(a.length, b.length);
  const minLen = Math.min(a.length, b.length);

  if (minLen >= 4 && Math.abs(a.length - b.length) <= 1) {
    const allowed = maxLen >= 7 ? 2 : 1;

    if (damerauLevenshteinDistance(a, b) <= allowed) {
      return true;
    }
  }

  const foldedA = foldPersianPhoneticFallback(a);
  const foldedB = foldPersianPhoneticFallback(b);

  if (foldedA && foldedB) {
    if (foldedA === foldedB) return true;

    if (
      Math.min(foldedA.length, foldedB.length) >= 4 &&
      Math.abs(foldedA.length - foldedB.length) <= 1 &&
      damerauLevenshteinDistance(foldedA, foldedB) <= 1
    ) {
      return true;
    }
  }

  if (minLen >= 3 && Math.abs(a.length - b.length) <= 2) {
    const skeletonA = buildConsonantSkeleton(a);
    const skeletonB = buildConsonantSkeleton(b);

    if (skeletonA.length >= 3 && skeletonA === skeletonB) {
      return true;
    }
  }

  return false;
}

/**
 * Validates a user-authored custom voice command phrase before saving.
 */
export function validateVoiceCommandPhrase(text: string): VoiceCommandValidationResult {
  const cleaned = text.replace(/\s+/g, " ").trim();

  if (!cleaned) {
    return { valid: false, reason: "empty" };
  }

  if (cleaned.length > VOICE_COMMAND_MAX_LENGTH) {
    return { valid: false, reason: "too_long" };
  }

  const normalized = normalizePersianVoiceText(cleaned);

  if (!/[\p{L}\p{N}]/u.test(normalized)) {
    return { valid: false, reason: "no_letters" };
  }

  return { valid: true };
}

/**
 * Strips leading polite wrappers to reveal the core actionable command phrase.
 */
export function extractVoiceCommandCorePhrase(text: string): string {
  let current = normalizePersianVoiceText(text);

  for (let i = 0; i < 3; i++) {
    const next = current.replace(POLITE_PREFIX_PATTERN, "").trim();

    if (next === current) break;
    current = next;
  }

  return current;
}

/**
 * Strips trailing polite fillers from an utterance.
 */
export function stripPoliteVoiceSuffix(text: string): string {
  let current = text.trim();

  for (let i = 0; i < 3; i++) {
    const next = current.replace(POLITE_SUFFIX_PATTERN, "").trim();

    if (next === current) break;
    current = next;
  }

  return current;
}
