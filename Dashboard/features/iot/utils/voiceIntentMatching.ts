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
  "کنید",
  "کردن",
  "بکن",
  "بکنید",
  "بشه",
  "بشود",
  "شود",
  "میشه",
  "میشود",
]);

const STATE_ALIASES = new Map<string, boolean>([
  ["روشن", true],
  ["روشنه", true],
  ["روشنش", true],
  ["فعال", true],
  ["فعاله", true],
  ["وصل", true],
  ["متصل", true],
  ["خاموش", false],
  ["خاموشه", false],
  ["خاموشش", false],
  ["غیرفعال", false],
  ["قطع", false],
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

    // ASCII fast path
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

    // ZWNJ / ZWJ -> word separator
    if (code === 0x200c || code === 0x200d) {
      if (!prevSpace) {
        out += " ";
        prevSpace = true;
      }

      continue;
    }

    // Standard Persian/Arabic block (all NFKC-invariant except U+06C0 handled via fallback)
    if (code >= 0x0621 && code <= 0x06ff && code !== 0x06c0) {
      // Arabic harakat / diacritics -> strip
      if ((code >= 0x064b && code <= 0x065f) || code === 0x0670) {
        continue;
      }

      // Persian digits ۰-۹ -> 0-9
      if (code >= 0x06f0 && code <= 0x06f9) {
        out += String.fromCharCode(code - 0x06f0 + 48);
        prevSpace = false;
        continue;
      }

      // Arabic-Indic digits ٠-٩ -> 0-9
      if (code >= 0x0660 && code <= 0x0669) {
        out += String.fromCharCode(code - 0x0660 + 48);
        prevSpace = false;
        continue;
      }

      // Arabic -> Persian letter normalization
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

      // Core Persian / Arabic letters
      if (
        (code >= 0x0621 && code <= 0x063a) ||
        (code >= 0x0641 && code <= 0x0648) ||
        code === 0x067e || // پ
        code === 0x0686 || // چ
        code === 0x0698 || // ژ
        code === 0x06a9 || // ک
        code === 0x06af || // گ
        code === 0x06cc // ی
      ) {
        out += value[i];
        prevSpace = false;
        continue;
      }

      // Arabic comma / semicolon / question mark -> space
      if (code === 0x060c || code === 0x061b || code === 0x061f) {
        if (!prevSpace) {
          out += " ";
          prevSpace = true;
        }

        continue;
      }
    }

    // Non-ASCII punctuation or extended Unicode scripts -> exact NFKC fallback
    return normalizeStrictVoicePhraseFallback(value);
  }

  return prevSpace && out.length > 0 ? out.slice(0, -1) : out;
}

export function normalizeStrictVoicePhrase(value: string): string {
  if (value.length === 0) return "";

  const cached = strictPhraseCache.get(value);

  if (cached !== undefined) return cached;

  const result = normalizeStrictVoicePhraseUncached(value);

  if (value.length <= 96) {
    if (strictPhraseCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
      strictPhraseCache.clear();
    }

    strictPhraseCache.set(value, result);
  }

  return result;
}

function normalizeSemanticWord(word: string): string {
  // Persian ASR commonly confuses پ/ب in very short words such as پمپ/بمب.
  return word.length <= 4 && word.indexOf("پ") !== -1 ? word.replaceAll("پ", "ب") : word;
}

export function normalizeSemanticVoicePhrase(value: string): string {
  if (value.length === 0) return "";

  const cached = semanticPhraseCache.get(value);

  if (cached !== undefined) return cached;

  const strict = normalizeStrictVoicePhrase(value);

  if (strict.length === 0) return "";

  const words = strict.split(" ");
  const canonicalWords: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];

    if (!word) continue;

    if (word === "غیر" && words[i + 1] === "فعال") {
      canonicalWords.push("خاموش");
      i++;
      continue;
    }

    if (FILLER_WORDS.has(word)) continue;

    const state = STATE_ALIASES.get(word);
    canonicalWords.push(
      state === undefined ? normalizeSemanticWord(word) : state ? "روشن" : "خاموش",
    );
  }

  if (canonicalWords.length > 1) {
    canonicalWords.sort();
  }

  const result = canonicalWords.join(" ");

  if (value.length <= 96) {
    if (semanticPhraseCache.size >= VOICE_PHRASE_CACHE_LIMIT) {
      semanticPhraseCache.clear();
    }

    semanticPhraseCache.set(value, result);
  }

  return result;
}

export interface ExtractedVoiceStateIntent {
  targetState: boolean | null;
  subject: string;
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

  for (let i = 0; i < words.length; i++) {
    const word = words[i];

    if (!word) continue;

    if (word === "نکن" || word === "نکنید" || word === "نشه" || word === "نشود") {
      return { targetState: null, subject: "" };
    }

    if (word === "غیر" && words[i + 1] === "فعال") {
      if (targetState === true) {
        hasConflictingStates = true;
      }

      targetState = false;
      i++;
      continue;
    }

    const state = STATE_ALIASES.get(word);

    if (state !== undefined) {
      if (targetState !== null && targetState !== state) {
        hasConflictingStates = true;
      }

      targetState = state;
      continue;
    }

    if (!FILLER_WORDS.has(word)) {
      subjectWords.push(normalizeSemanticWord(word));
    }
  }

  return {
    targetState: hasConflictingStates ? null : targetState,
    subject: subjectWords.join(" "),
  };
}
