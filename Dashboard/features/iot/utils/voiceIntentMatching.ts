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

function normalizeDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const code = digit.charCodeAt(0);

    return String.fromCharCode(code >= 0x06f0 ? code - 0x06f0 + 48 : code - 0x0660 + 48);
  });
}

export function normalizeStrictVoicePhrase(value: string): string {
  let normalized = normalizeDigits(value.normalize("NFKC").toLowerCase());
  normalized = normalized.replace(/[\u064B-\u065F\u0670]/g, "");
  normalized = normalized.replace(/[يىكةۀأإآ]/g, (letter) => ARABIC_TO_PERSIAN.get(letter) ?? letter);
  normalized = normalized.replace(/[\u200c\u200d]/g, " ");
  normalized = normalized.replace(/[^\p{L}\p{N}\s]/gu, " ");

  return normalized.replace(/\s+/g, " ").trim();
}

function normalizeSemanticWord(word: string): string {
  // Persian ASR commonly confuses پ/ب in very short words such as پمپ/بمب.
  return word.length <= 4 ? word.replace(/پ/g, "ب") : word;
}

export function normalizeSemanticVoicePhrase(value: string): string {
  const words = normalizeStrictVoicePhrase(value).split(" ");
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
    canonicalWords.push(state === undefined ? normalizeSemanticWord(word) : state ? "روشن" : "خاموش");
  }

  return canonicalWords.sort().join(" ");
}

export interface ExtractedVoiceStateIntent {
  targetState: boolean | null;
  subject: string;
}

export function extractVoiceStateIntent(value: string): ExtractedVoiceStateIntent {
  const words = normalizeStrictVoicePhrase(value).split(" ");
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
