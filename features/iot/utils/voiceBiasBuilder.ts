const MAX_BIAS_PHRASES = 64;
const MAX_PHRASE_LEN = 48;

const CORE_HOME_VERBS = [
  "روشن",
  "خاموش",
  "باز",
  "بسته",
  "زیاد",
  "کم",
  "قطع",
  "وصل",
  "چراغ",
  "لامپ",
  "پنکه",
  "کولر",
  "پریز",
  "پرده",
  "روشنش",
  "خاموشش",
  "ببند",
  "فعال",
  "غیرفعال",
  "بزن",
  "اجرا",
  "کن",
];

export interface HomeBiasInput {
  wakePhrase?: string;
  rooms?: string[];
  devices?: string[];
  groups?: string[];
  segments?: string[];
}

export function buildHomeContextBiasPhrases(input: HomeBiasInput): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushClean = (raw: string | undefined) => {
    if (!raw || result.length >= MAX_BIAS_PHRASES) {
      return;
    }

    const cleaned = raw.replace(/\s+/g, " ").trim();

    if (cleaned.length < 2 || cleaned.length > MAX_PHRASE_LEN) {
      return;
    }

    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  };

  pushClean(input.wakePhrase);

  // The ASR often surfaces the wake phrase in its colloquial spellings; bias
  // those forms too so the decoded tokens stay recognisable as the wake word.
  const wakePhrase = input.wakePhrase?.replace(/\s+/g, " ").trim();

  if (wakePhrase?.startsWith("هی ")) {
    const tail = wakePhrase.slice(3);
    pushClean(`ای ${tail}`);
    pushClean(`های ${tail}`);

    if (tail.endsWith("خانه")) {
      pushClean(`ای ${tail.slice(0, -4)}خونه`);
      pushClean(`هی ${tail.slice(0, -4)}خونه`);
    }
  }

  for (const name of input.devices ?? []) {
    pushClean(name);
  }

  for (const name of input.groups ?? []) {
    pushClean(name);
  }

  for (const name of input.rooms ?? []) {
    pushClean(name);
  }

  for (const name of input.segments ?? []) {
    pushClean(name);
  }

  for (const verb of CORE_HOME_VERBS) {
    pushClean(verb);
  }

  return result;
}
