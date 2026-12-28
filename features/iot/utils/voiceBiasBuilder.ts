const MAX_BIAS_PHRASES = 64;
const MAX_PHRASE_LEN = 48;

const ESSENTIAL_HOME_VERBS = ["روشن", "خاموش", "باز", "بسته", "ببند", "روشنش", "خاموشش", "کن"];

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
  commands?: string[];
  rooms?: string[];
  devices?: string[];
  groups?: string[];
  segments?: string[];
}

export function buildHomeContextBiasPhrases(input: HomeBiasInput): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushCleanWithCap = (raw: string | undefined, cap: number) => {
    if (!raw || result.length >= cap) {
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

  const pushClean = (raw: string | undefined) => pushCleanWithCap(raw, MAX_BIAS_PHRASES);

  // Reserve space for essential Persian action verbs so large homes never crowd
  // out core on/off/open/close tokens from the 64-phrase decoder bias list.
  const entityCap = MAX_BIAS_PHRASES - ESSENTIAL_HOME_VERBS.length;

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

  // Reserve minimum room/group slots so large homes never let devices alone
  // evict every group and room name from the 64-phrase decoder bias list.
  const commands = input.commands ?? [];
  const devices = input.devices ?? [];
  const groups = input.groups ?? [];
  const rooms = input.rooms ?? [];
  const segments = input.segments ?? [];

  const totalEntities =
    commands.length + devices.length + groups.length + rooms.length + segments.length;

  const availableForEntities = Math.max(0, entityCap - result.length);
  const reserveOverflow = totalEntities > availableForEntities;
  const commandReserve = reserveOverflow ? Math.min(commands.length, 8) : 0;
  const groupReserve = reserveOverflow ? Math.min(groups.length, 8) : 0;
  const roomReserve = reserveOverflow ? Math.min(rooms.length, 8) : 0;

  const commandFirstCap = reserveOverflow
    ? Math.max(0, entityCap - groupReserve - roomReserve)
    : entityCap;

  for (const name of commands) {
    pushCleanWithCap(name, commandFirstCap);
  }

  const deviceFirstCap = reserveOverflow
    ? Math.max(0, entityCap - groupReserve - roomReserve)
    : entityCap;

  for (const name of devices) {
    pushCleanWithCap(name, deviceFirstCap);
  }

  for (const name of groups) {
    pushCleanWithCap(name, reserveOverflow ? entityCap - roomReserve : entityCap);
  }

  for (const name of rooms) {
    pushCleanWithCap(name, entityCap);
  }

  // Re-offer overflow commands/devices before segments so unused reserve slots stay useful.
  if (reserveOverflow && commandReserve > 0) {
    for (const name of commands) {
      pushCleanWithCap(name, entityCap);
    }
  }

  if (reserveOverflow) {
    for (const name of devices) {
      pushCleanWithCap(name, entityCap);
    }

    for (const name of groups) {
      pushCleanWithCap(name, entityCap);
    }
  }

  for (const name of segments) {
    pushCleanWithCap(name, entityCap);
  }

  for (const verb of ESSENTIAL_HOME_VERBS) {
    pushClean(verb);
  }

  for (const verb of CORE_HOME_VERBS) {
    pushClean(verb);
  }

  return result;
}
