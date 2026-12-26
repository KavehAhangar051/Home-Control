/**
 * Builds the small, exact-match command snapshot used by Android when the WebView is gone.
 * Only ordinary digital outputs, bounded push-button pulses and all-digital safe groups are
 * included; analog outputs, composite members and macros stay on the live WebView path.
 */

export interface BackgroundVoiceSegmentLike {
  id?: string;
  pin: string;
  title?: string;
  group?: string | null;
  extraGroups?: readonly string[];
  type?: string | null;
  mode?: string | null;
  outputCategory?: string | null;
}

export interface BackgroundVoiceCompositeLike {
  kind?: string;
  hideMemberSegments?: boolean;
  thermostat?: { sensorSegmentId: string; outputs: ReadonlyArray<{ segmentId: string }> };
  smartDoor?: { sensorSegmentId: string; controlSegmentId: string; lockSegmentId?: string };
  rgbController?: {
    redSegmentId: string;
    greenSegmentId: string;
    blueSegmentId: string;
    whiteSegmentId?: string;
  };
  customBundle?: { memberSegmentIds: readonly string[] };
  memberSegmentIds?: readonly string[];
}

export interface BackgroundVoiceAction {
  pin: number;
  state: boolean;
  /** Optional bounded pulse duration in seconds (used for push buttons). */
  timerSec?: number;
}

export interface BackgroundVoiceRoute {
  phrase: string;
  actions: BackgroundVoiceAction[];
}

export interface BackgroundVoiceRouteInput {
  authorizedSegments: readonly BackgroundVoiceSegmentLike[];
  compositeDevices?: readonly BackgroundVoiceCompositeLike[];
  safeGroupNames?: readonly string[];
}

export const MAX_BACKGROUND_ROUTES = 128;
export const MAX_BACKGROUND_ROUTE_ACTIONS = 16;
export const BACKGROUND_PULSE_SECONDS = 1;
const MAX_PHRASE_LENGTH = 80;

const STRIPPED_MARKS = /[\u0640\u0670\u064B-\u065F\u06D6-\u06ED\u200B\u200D\u200E\u200F\uFEFF]/g;
const LETTER_OR_DIGIT = /[A-Za-z0-9\u0621-\u063A\u0641-\u064A\u066E-\u06D3]/;

/** Mirrors PersianWakePhraseMatcher.normalize in native WakeWordConfig. */
export function normalizeBackgroundPhrase(input: string | null | undefined): string {
  if (!input) {
    return "";
  }

  const stripped = input.replace(STRIPPED_MARKS, "");
  let out = "";
  let lastWasSpace = true;

  for (let i = 0; i < stripped.length; i += 1) {
    let code = stripped.charCodeAt(i);

    if (code === 0x064a || code === 0x0649 || code === 0x0626 || code === 0x06cc) {
      code = 0x06cc;
    } else if (code === 0x0643 || code === 0x06a9) {
      code = 0x06a9;
    } else if (code === 0x0622 || code === 0x0623 || code === 0x0625 || code === 0x0671) {
      code = 0x0627;
    } else if (code === 0x0629) {
      code = 0x0647;
    } else if (code === 0x0624) {
      code = 0x0648;
    } else if (code >= 0x06f0 && code <= 0x06f9) {
      code = 0x30 + (code - 0x06f0);
    } else if (code >= 0x0660 && code <= 0x0669) {
      code = 0x30 + (code - 0x0660);
    }

    const char = String.fromCharCode(code);

    if (code === 0x200c || code === 0x00a0 || !LETTER_OR_DIGIT.test(char)) {
      if (!lastWasSpace) {
        out += " ";
        lastWasSpace = true;
      }
      continue;
    }

    out += char.toLowerCase();
    lastWasSpace = false;
  }

  return out.trim();
}

export function normalizeBackgroundWsHost(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }

  const host = raw.trim().toLowerCase();

  if (!host || host.length > 253) {
    return null;
  }

  if (host.endsWith(".local")) {
    const name = host.slice(0, -6);

    if (!name || name.length > 63 || name.startsWith("-") || name.endsWith("-")) {
      return null;
    }

    return /^[a-z0-9-]+$/.test(name) ? host : null;
  }

  const parts = host.split(".");

  if (parts.length !== 4) {
    return null;
  }

  const values: number[] = [];

  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }

    const value = Number(part);

    if (!Number.isInteger(value) || value < 0 || value > 255) {
      return null;
    }

    values.push(value);
  }

  const privateLan =
    values[0] === 10 ||
    (values[0] === 172 && values[1] >= 16 && values[1] <= 31) ||
    (values[0] === 192 && values[1] === 168);

  return privateLan ? host : null;
}

function compositeMemberIds(devices: readonly BackgroundVoiceCompositeLike[] | undefined): Set<string> {
  const ids = new Set<string>();

  if (!devices) {
    return ids;
  }

  for (const device of devices) {
    if (device.kind === "thermostat" && device.thermostat) {
      ids.add(device.thermostat.sensorSegmentId);

      for (const output of device.thermostat.outputs) {
        ids.add(output.segmentId);
      }
    } else if (device.kind === "smart_door" && device.smartDoor) {
      ids.add(device.smartDoor.sensorSegmentId);
      ids.add(device.smartDoor.controlSegmentId);

      if (device.smartDoor.lockSegmentId) {
        ids.add(device.smartDoor.lockSegmentId);
      }
    } else if (device.kind === "rgb_controller" && device.rgbController) {
      ids.add(device.rgbController.redSegmentId);
      ids.add(device.rgbController.greenSegmentId);
      ids.add(device.rgbController.blueSegmentId);

      if (device.rgbController.whiteSegmentId) {
        ids.add(device.rgbController.whiteSegmentId);
      }
    } else {
      const members = device.customBundle?.memberSegmentIds ?? device.memberSegmentIds ?? [];

      for (const id of members) {
        ids.add(id);
      }
    }
  }

  return ids;
}

function safeDigitalPin(segment: BackgroundVoiceSegmentLike, blockedIds: ReadonlySet<string>): number | null {
  const pinText = segment.pin?.trim() ?? "";

  if (!/^(0|[1-9]\d{0,2})$/.test(pinText)) {
    return null;
  }

  const pin = Number(pinText);

  if (!Number.isInteger(pin) || pin < 0 || pin > 127) {
    return null;
  }

  if (segment.type !== "gpio_toggle" || segment.mode === "push") {
    return null;
  }

  if (!segment.title?.trim()) {
    return null;
  }

  if (segment.id && blockedIds.has(segment.id)) {
    return null;
  }

  return pin;
}

function safeOutput(
  segment: BackgroundVoiceSegmentLike,
  blockedIds: ReadonlySet<string>,
): { pin: number; push: boolean } | null {
  const pinText = segment.pin?.trim() ?? "";

  if (!/^(0|[1-9]\d{0,2})$/.test(pinText)) {
    return null;
  }

  const pin = Number(pinText);

  if (!Number.isInteger(pin) || pin < 0 || pin > 127) {
    return null;
  }

  if (segment.type !== "gpio_toggle") {
    return null;
  }

  if (!segment.title?.trim()) {
    return null;
  }

  if (segment.id && blockedIds.has(segment.id)) {
    return null;
  }

  return { pin, push: segment.mode === "push" };
}

function phrasesForPush(title: string): string[] {
  const name = title.trim();

  return [`${name} بزن`, `${name} رو بزن`, `بزن ${name}`];
}

function phrasesForTarget(title: string): { on: string[]; off: string[] } {
  const name = title.trim();

  return {
    on: [
      `${name} روشن`,
      `${name} رو روشن کن`,
      `${name} روشن کن`,
      `روشن کن ${name}`,
      `${name} رو`,
    ],
    off: [
      `${name} خاموش`,
      `${name} رو خاموش کن`,
      `${name} خاموش کن`,
      `خاموش کن ${name}`,
      `${name} رو خاموش`,
    ],
  };
}

/**
 * Builds route entries with exact normalized phrases. A phrase that maps to two different
 * payloads is dropped so background dispatch fails closed on ambiguity.
 */
export function buildBackgroundVoiceRoutes(input: BackgroundVoiceRouteInput): BackgroundVoiceRoute[] {
  const blockedIds = compositeMemberIds(input.compositeDevices);
  const safeByPin = new Map<number, BackgroundVoiceSegmentLike>();

  const outputsByPin = new Map<
    number,
    { segment: BackgroundVoiceSegmentLike; push: boolean; seenPush: boolean; seenDigital: boolean }
  >();

  for (const segment of input.authorizedSegments) {
    const output = safeOutput(segment, blockedIds);

    if (output === null) {
      continue;
    }

    const existing = outputsByPin.get(output.pin);

    if (!existing) {
      outputsByPin.set(output.pin, {
        segment,
        push: output.push,
        seenPush: output.push,
        seenDigital: !output.push,
      });
      continue;
    }

    // A pin shared by a push and a normal output is ambiguous: drop both.
    if (output.push) {
      existing.seenPush = true;
    } else {
      existing.seenDigital = true;
    }

    if (existing.seenPush && existing.seenDigital) {
      existing.push = false;
      existing.segment = { ...existing.segment, type: "ambiguous" };
    }
  }

  const entries: BackgroundVoiceRoute[] = [];

  for (const [pin, entry] of outputsByPin) {
    if (entry.segment.type === "ambiguous") {
      continue;
    }

    if (entry.push) {
      for (const phrase of phrasesForPush(entry.segment.title ?? "")) {
        entries.push({
          phrase,
          actions: [{ pin, state: true, timerSec: BACKGROUND_PULSE_SECONDS }],
        });
      }

      continue;
    }

    const phrases = phrasesForTarget(entry.segment.title ?? "");

    for (const phrase of phrases.on) {
      entries.push({ phrase, actions: [{ pin, state: true }] });
    }

    for (const phrase of phrases.off) {
      entries.push({ phrase, actions: [{ pin, state: false }] });
    }
  }

  for (const groupName of input.safeGroupNames ?? []) {
    const members = input.authorizedSegments.filter(
      (segment) => segment.group?.trim() === groupName.trim(),
    );

    if (members.length === 0 || members.length > MAX_BACKGROUND_ROUTE_ACTIONS) {
      continue;
    }

    const pins = new Set<number>();

    for (const member of members) {
      const pin = safeDigitalPin(member, blockedIds);

      if (pin === null || pins.has(pin)) {
        pins.clear();
        break;
      }

      pins.add(pin);
    }

    if (pins.size !== members.length) {
      continue;
    }

    const actionsOn = [...pins].map((pin) => ({ pin, state: true }));
    const actionsOff = [...pins].map((pin) => ({ pin, state: false }));
    const phrases = phrasesForTarget(groupName);

    for (const phrase of phrases.on) {
      entries.push({ phrase, actions: actionsOn });
    }

    for (const phrase of phrases.off) {
      entries.push({ phrase, actions: actionsOff });
    }
  }

  const seen = new Map<string, { key: string; route: BackgroundVoiceRoute }>();
  const ambiguous = new Set<string>();

  for (const entry of entries) {
    const phrase = normalizeBackgroundPhrase(entry.phrase);

    if (!phrase || phrase.length > MAX_PHRASE_LENGTH || ambiguous.has(phrase)) {
      continue;
    }

    const key = entry.actions
      .map(
        (action) =>
          `${action.pin}=${action.state ? 1 : 0}@${action.timerSec ? action.timerSec : 0}`,
      )
      .join(",");
    const existing = seen.get(phrase);

    if (!existing) {
      seen.set(phrase, { key, route: { phrase, actions: entry.actions } });
    } else if (existing.key !== key) {
      seen.delete(phrase);
      ambiguous.add(phrase);
    }
  }

  return [...seen.values()].slice(0, MAX_BACKGROUND_ROUTES).map((item) => item.route);
}

export function buildBackgroundActionSpec(actions: readonly BackgroundVoiceAction[]): string {
  return actions
    .map(
      (action) =>
        `${action.pin}:${action.state ? 1 : 0}${action.timerSec ? `:${action.timerSec}` : ""}`,
    )
    .join(",");
}
