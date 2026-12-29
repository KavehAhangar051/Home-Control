import type { GroupsSlice, Segment } from "@/features/iot/hooks/store/types";
import {
  AUX_CHIP_CODE_MAP,
  type AuxChipType,
  type AuxNodeConfig,
} from "@/features/iot/services/config/types";
import { GENERATED_PROTOCOL_BOUNDS } from "@/features/iot/services/mqtt/protocol.generated";
import type { JsonObject } from "@/lib/json";
import { isJsonBoolean, isJsonNumber, isJsonString } from "@/lib/json";

export const LOCAL_GPIO_MIN = GENERATED_PROTOCOL_BOUNDS.LOCAL_GPIO_MIN;
export const LOCAL_GPIO_MAX = GENERATED_PROTOCOL_BOUNDS.LOCAL_GPIO_MAX;
export const VIRTUAL_PIN_MIN = GENERATED_PROTOCOL_BOUNDS.VIRTUAL_PIN_MIN;
export const VIRTUAL_PIN_MAX = GENERATED_PROTOCOL_BOUNDS.VIRTUAL_PIN_MAX;
export const MAX_AUX_NODES = GENERATED_PROTOCOL_BOUNDS.MAX_AUX_NODES;
export const MAX_AUX_PIN_CAPACITY = GENERATED_PROTOCOL_BOUNDS.MAX_AUX_NODE_PIN_CAPACITY;
export const MAX_TOTAL_SEGMENTS = GENERATED_PROTOCOL_BOUNDS.MAX_SEGMENTS;
export const AUX_NODE_NAME_MAX_BYTES = GENERATED_PROTOCOL_BOUNDS.AUX_NODE_NAME_MAX_BYTES;

export interface AuxChipMeta {
  chipType: AuxChipType;
  code: number;
  label: string;
  shortLabel: string;
  defaultCapacity: number;
  suggestedPins: readonly number[];
  recommendedPins?: readonly number[];
  validRemotePins?: readonly number[];
  supportedSegmentTypes?: readonly string[];
  pinNotes?: Readonly<Record<number, string>>;
}

export const AUX_CHIP_META: Readonly<Record<AuxChipType, AuxChipMeta>> = {
  unknown: {
    chipType: "unknown",
    code: AUX_CHIP_CODE_MAP.unknown,
    label: "برد سفارشی (ESP)",
    shortLabel: "ESP",
    defaultCapacity: 4,
    suggestedPins: Array.from({ length: 40 }, (_, i) => i),
  },
  esp8266_01: {
    chipType: "esp8266_01",
    code: AUX_CHIP_CODE_MAP.esp8266_01,
    label: "ESP8266-01 / 01S",
    shortLabel: "ESP8266-01",
    defaultCapacity: 2,
    suggestedPins: [0, 2, 1, 3],
    recommendedPins: [0, 2],
    validRemotePins: [0, 2, 1, 3],
    supportedSegmentTypes: ["gpio_toggle"],
    pinNotes: {
      0: "پیشنهادی (GPIO0)",
      2: "پیشنهادی (GPIO2)",
      1: "اختیاری (TX)",
      3: "اختیاری (RX)",
    },
  },
  esp8266_12: {
    chipType: "esp8266_12",
    code: AUX_CHIP_CODE_MAP.esp8266_12,
    label: "ESP8266-12E / NodeMCU",
    shortLabel: "ESP8266-12",
    defaultCapacity: 8,
    suggestedPins: [0, 2, 4, 5, 12, 13, 14, 15, 16, 17],
    pinNotes: {
      17: "A0 (آنالوگ)",
    },
  },
  esp32: {
    chipType: "esp32",
    code: AUX_CHIP_CODE_MAP.esp32,
    label: "ESP32 DevKit",
    shortLabel: "ESP32",
    defaultCapacity: 12,
    suggestedPins: [
      2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39,
    ],
  },
  esp32_c3: {
    chipType: "esp32_c3",
    code: AUX_CHIP_CODE_MAP.esp32_c3,
    label: "ESP32-C3",
    shortLabel: "ESP32-C3",
    defaultCapacity: 8,
    suggestedPins: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 21],
  },
  esp32_s3: {
    chipType: "esp32_s3",
    code: AUX_CHIP_CODE_MAP.esp32_s3,
    label: "ESP32-S3",
    shortLabel: "ESP32-S3",
    defaultCapacity: 12,
    suggestedPins: [
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 38, 39,
    ],
  },
};

export const AUX_CHIP_OPTIONS: readonly AuxChipMeta[] = [
  AUX_CHIP_META.esp8266_01,
  AUX_CHIP_META.esp8266_12,
  AUX_CHIP_META.esp32,
  AUX_CHIP_META.esp32_c3,
  AUX_CHIP_META.esp32_s3,
  AUX_CHIP_META.unknown,
];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function isLocalGpioPin(pin: number): boolean {
  return Number.isInteger(pin) && pin >= LOCAL_GPIO_MIN && pin <= LOCAL_GPIO_MAX;
}

export function isVirtualPin(pin: number): boolean {
  return Number.isInteger(pin) && pin >= VIRTUAL_PIN_MIN && pin <= VIRTUAL_PIN_MAX;
}

export function isValidManagedPin(pin: number): boolean {
  return Number.isInteger(pin) && pin >= LOCAL_GPIO_MIN && pin <= VIRTUAL_PIN_MAX;
}

export function isValidRemotePin(pin: number): boolean {
  return Number.isInteger(pin) && pin >= LOCAL_GPIO_MIN && pin <= LOCAL_GPIO_MAX;
}

const HEX_BYTE_UPPER: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i < 16 ? `0${i.toString(16).toUpperCase()}` : i.toString(16).toUpperCase(),
);

function hexNibbleFromCode(code: number): number {
  if (code >= 48 && code <= 57) return code - 48; // '0'..'9'

  if (code >= 65 && code <= 70) return code - 55; // 'A'..'F'

  if (code >= 97 && code <= 102) return code - 87; // 'a'..'f'

  return -1;
}

/**
 * Safely truncates a UTF-8 string so its encoded byte length never exceeds `maxBytes`
 * without splitting multi-byte Persian/Unicode code points.
 */
export function truncateUtf8Bytes(input: string, maxBytes: number): Uint8Array {
  const trimmed = input.trim();
  const len = trimmed.length;

  if (len === 0 || maxBytes <= 0) {
    return new Uint8Array(0);
  }

  // Fast ASCII path: avoid TextEncoder entirely when every character fits in 1 UTF-8 byte.
  const limit = len < maxBytes ? len : maxBytes;
  let asciiEnd = 0;

  while (asciiEnd < limit && trimmed.charCodeAt(asciiEnd) < 0x80) {
    asciiEnd++;
  }

  if (asciiEnd === limit) {
    const out = new Uint8Array(limit);

    for (let i = 0; i < limit; i++) {
      out[i] = trimmed.charCodeAt(i);
    }

    return out;
  }

  // Non-ASCII path: walk UTF-16 code units once to determine exact byte length and cut point.
  let byteLen = asciiEnd;
  let cutIndex = asciiEnd;

  while (cutIndex < len) {
    const code = trimmed.charCodeAt(cutIndex);
    let charBytes: number;
    let step = 1;

    if (code < 0x80) {
      charBytes = 1;
    } else if (code < 0x800) {
      charBytes = 2;
    } else if (code >= 0xd800 && code <= 0xdbff && cutIndex + 1 < len) {
      const next = trimmed.charCodeAt(cutIndex + 1);

      if (next >= 0xdc00 && next <= 0xdfff) {
        charBytes = 4;
        step = 2;
      } else {
        charBytes = 3;
      }
    } else {
      charBytes = 3;
    }

    if (byteLen + charBytes > maxBytes) break;

    byteLen += charBytes;
    cutIndex += step;
  }

  const out = new Uint8Array(byteLen);
  let pos = 0;

  for (let i = 0; i < cutIndex; i++) {
    const code = trimmed.charCodeAt(i);

    if (code < 0x80) {
      out[pos++] = code;
    } else if (code < 0x800) {
      out[pos++] = 0xc0 | (code >> 6);
      out[pos++] = 0x80 | (code & 0x3f);
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < cutIndex) {
      const next = trimmed.charCodeAt(i + 1);

      if (next >= 0xdc00 && next <= 0xdfff) {
        const cp = 0x10000 + (((code - 0xd800) << 10) | (next - 0xdc00));
        out[pos++] = 0xf0 | (cp >> 18);
        out[pos++] = 0x80 | ((cp >> 12) & 0x3f);
        out[pos++] = 0x80 | ((cp >> 6) & 0x3f);
        out[pos++] = 0x80 | (cp & 0x3f);
        i++;
        continue;
      }

      out[pos++] = 0xe0 | (code >> 12);
      out[pos++] = 0x80 | ((code >> 6) & 0x3f);
      out[pos++] = 0x80 | (code & 0x3f);
    } else {
      out[pos++] = 0xe0 | (code >> 12);
      out[pos++] = 0x80 | ((code >> 6) & 0x3f);
      out[pos++] = 0x80 | (code & 0x3f);
    }
  }

  return out;
}

export function truncateUtf8String(input: string, maxBytes: number): string {
  const trimmed = input.trim();
  const len = trimmed.length;

  if (len === 0 || maxBytes <= 0) return "";

  let byteLen = 0;
  let i = 0;

  while (i < len) {
    const code = trimmed.charCodeAt(i);
    let charBytes: number;
    let step = 1;

    if (code < 0x80) {
      charBytes = 1;
    } else if (code < 0x800) {
      charBytes = 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const next = trimmed.charCodeAt(i + 1);

      if (next >= 0xdc00 && next <= 0xdfff) {
        charBytes = 4;
        step = 2;
      } else {
        // Lone high surrogate: preserve TextEncoder/TextDecoder replacement semantics
        return textDecoder.decode(textEncoder.encode(trimmed).slice(0, maxBytes));
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return textDecoder.decode(textEncoder.encode(trimmed).slice(0, maxBytes));
    } else {
      charBytes = 3;
    }

    if (byteLen + charBytes > maxBytes) {
      return trimmed.slice(0, i);
    }

    byteLen += charBytes;
    i += step;
  }

  return trimmed;
}

export type MacValidationResult =
  { ok: true; formatted: string; bytes: Uint8Array } | { ok: false; error: string };

const MAC_INVALID_ERROR =
  "آدرس MAC نامعتبر است (باید دقیقاً 12 کاراکتر هگزادسیمال باشد، مثل AA:BB:CC:DD:EE:FF).";

/**
 * Validates and normalizes an IEEE 802 MAC address.
 * Accepts `AA:BB:CC:DD:EE:FF`, `AA-BB-CC-DD-EE-FF`, or `AABBCCDDEEFF`.
 * Rejects wrong length, non-hex characters, all-zeros (`00:..:00`), and broadcast (`FF:..:FF`).
 */
export function parseAndValidateMac(input: string): MacValidationResult {
  const bytes = new Uint8Array(6);
  let nibbleCount = 0;
  let highNibble = 0;

  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);

    if (
      code === 58 || // ':'
      code === 45 || // '-'
      code === 32 || // ' '
      (code >= 9 && code <= 13) ||
      code === 0xa0
    ) {
      continue;
    }

    const nibble = hexNibbleFromCode(code);

    if (nibble < 0) {
      if (code > 127 && /\s/.test(input.charAt(i))) continue;

      return { ok: false, error: MAC_INVALID_ERROR };
    }

    if (nibbleCount >= 12) {
      return { ok: false, error: MAC_INVALID_ERROR };
    }

    if ((nibbleCount & 1) === 0) {
      highNibble = nibble << 4;
    } else {
      bytes[nibbleCount >> 1] = highNibble | nibble;
    }

    nibbleCount++;
  }

  if (nibbleCount !== 12) {
    return { ok: false, error: MAC_INVALID_ERROR };
  }

  const b0 = bytes[0]!;
  const b1 = bytes[1]!;
  const b2 = bytes[2]!;
  const b3 = bytes[3]!;
  const b4 = bytes[4]!;
  const b5 = bytes[5]!;

  if ((b0 | b1 | b2 | b3 | b4 | b5) === 0) {
    return { ok: false, error: "آدرس MAC نمی‌تواند تمام صفر (00:00:00:00:00:00) باشد." };
  }

  if ((b0 & b1 & b2 & b3 & b4 & b5) === 0xff) {
    return { ok: false, error: "آدرس Broadcast (FF:FF:FF:FF:FF:FF) مجاز نیست." };
  }

  if ((b0 & 0x01) !== 0) {
    return {
      ok: false,
      error: "آدرس MAC باید Unicast باشد (بیت کم‌ارزش بایت اول باید زوج باشد).",
    };
  }

  return {
    ok: true,
    formatted: `${HEX_BYTE_UPPER[b0]}:${HEX_BYTE_UPPER[b1]}:${HEX_BYTE_UPPER[b2]}:${HEX_BYTE_UPPER[b3]}:${HEX_BYTE_UPPER[b4]}:${HEX_BYTE_UPPER[b5]}`,
    bytes,
  };
}

/**
 * Live input formatter for MAC text fields: strips invalid characters and inserts `:` pairs.
 */
export function formatMacLiveInput(input: string): string {
  const hex = input
    .replaceAll(/[^0-9a-fA-F]/g, "")
    .toUpperCase()
    .slice(0, 12);

  const parts: string[] = [];

  for (let i = 0; i < hex.length; i += 2) {
    parts.push(hex.slice(i, i + 2));
  }

  return parts.join(":");
}

export function allocateNextAuxNodeId(existing: readonly AuxNodeConfig[]): number | null {
  let usedMask = 0;

  for (let i = 0; i < existing.length; i++) {
    const node = existing[i];
    if (!node) continue;
    const id = node.nodeId;

    if (id >= 1 && id <= MAX_AUX_NODES) {
      usedMask |= 1 << id;
    }
  }

  for (let id = 1; id <= MAX_AUX_NODES; id++) {
    if ((usedMask & (1 << id)) === 0) return id;
  }

  return null;
}

export function allocateNextVirtualPin(
  segments: readonly Pick<Segment, "type" | "pin">[],
): number | null {
  const span = VIRTUAL_PIN_MAX - VIRTUAL_PIN_MIN + 1;
  const used = new Uint8Array(span);

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment || segment.type === "placeholder") continue;

    const pin = Number(segment.pin);

    if (Number.isInteger(pin) && pin >= VIRTUAL_PIN_MIN && pin <= VIRTUAL_PIN_MAX) {
      used[pin - VIRTUAL_PIN_MIN] = 1;
    }
  }

  for (let offset = 0; offset < span; offset++) {
    if (used[offset] === 0) return VIRTUAL_PIN_MIN + offset;
  }

  return null;
}

export function isVirtualSegment(
  segment?: Pick<Segment, "isVirtual" | "pin" | "moduleId"> | null,
): boolean {
  if (!segment) return false;

  if (segment.moduleId !== undefined && segment.moduleId >= 1) return false;

  if (segment.isVirtual === true) return true;

  const pinNum = Number(segment.pin);

  return segment.pin !== "" && isVirtualPin(pinNum);
}

export function formatSegmentPinLabel(
  segment: Pick<Segment, "pin" | "isVirtual" | "remotePin" | "moduleId" | "moduleChannel">,
  compact = false,
): string {
  if (
    segment.moduleId !== undefined &&
    segment.moduleId >= 1 &&
    segment.moduleChannel !== undefined
  ) {
    return compact
      ? `Mod#${segment.moduleId} · CH ${segment.moduleChannel}`
      : `ماژول #${segment.moduleId} · خروجی ${segment.moduleChannel + 1} (vPin ${segment.pin})`;
  }

  if (isVirtualSegment(segment)) {
    const rpin =
      segment.remotePin !== undefined && Number.isInteger(segment.remotePin)
        ? segment.remotePin
        : "?";

    return compact ? `R${rpin} · v${segment.pin}` : `Remote GPIO ${rpin} · vPin ${segment.pin}`;
  }

  return `GPIO ${segment.pin}`;
}

export function getAuxNodeActiveSegmentCount(
  segments: readonly Pick<Segment, "type" | "isVirtual" | "nodeId" | "remotePin">[],
  nodeId: number,
): number {
  let count = 0;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];

    if (s && s.type !== "placeholder" && s.isVirtual && s.nodeId === nodeId) {
      count += 1;
    }
  }

  return count;
}

export function getOccupiedRemotePins(
  segments: readonly Pick<Segment, "type" | "isVirtual" | "nodeId" | "remotePin">[],
  nodeId: number,
): Set<number> {
  const used = new Set<number>();

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];

    if (
      s &&
      s.type !== "placeholder" &&
      s.isVirtual &&
      s.nodeId === nodeId &&
      s.remotePin !== undefined &&
      Number.isInteger(s.remotePin)
    ) {
      used.add(s.remotePin);
    }
  }

  return used;
}

export function findAuxNodeByGroup(
  auxNodes: readonly AuxNodeConfig[],
  groupName: string,
): AuxNodeConfig | undefined {
  const normalized = groupName.trim();

  return auxNodes.find((n) => n.groupName === normalized);
}

function isAuxChipType(value: string): value is AuxChipType {
  return Object.hasOwn(AUX_CHIP_CODE_MAP, value);
}

function resolveAuxChipType(raw: string | number | undefined): AuxChipType {
  if (isJsonNumber(raw) && Number.isInteger(raw)) {
    switch (raw) {
      case 0:
        return "unknown";
      case 1:
        return "esp8266_01";
      case 2:
        return "esp8266_12";
      case 3:
        return "esp32";
      case 4:
        return "esp32_c3";
      case 5:
        return "esp32_s3";
      default:
        return "unknown";
    }
  }

  if (isJsonString(raw) && isAuxChipType(raw)) {
    return raw;
  }

  return "unknown";
}

export function normalizeAuxNodeRecord(
  raw: Partial<AuxNodeConfig> | JsonObject,
): AuxNodeConfig | null {
  const nodeId = Number(raw.nodeId);

  if (!Number.isInteger(nodeId) || nodeId < 1 || nodeId > MAX_AUX_NODES) {
    return null;
  }

  const mac = isJsonString(raw.mac) ? raw.mac : "";
  const macRes = mac ? parseAndValidateMac(mac) : null;

  if (!macRes?.ok) {
    return null;
  }

  const rawCap = Number(raw.pinCapacity);

  const pinCapacity = Number.isFinite(rawCap)
    ? Math.min(MAX_AUX_PIN_CAPACITY, Math.max(1, Math.round(rawCap)))
    : 4;

  const chipTypeValue =
    isJsonString(raw.chipType) || isJsonNumber(raw.chipType) ? raw.chipType : undefined;

  const chipType = resolveAuxChipType(chipTypeValue);

  const name = truncateUtf8String(
    (isJsonString(raw.name) ? raw.name.trim() : "") || `برد کمکی ${nodeId}`,
    AUX_NODE_NAME_MAX_BYTES,
  );

  const groupName = (isJsonString(raw.groupName) ? raw.groupName.trim() : "") || name;

  const normalizedNode: AuxNodeConfig = {
    nodeId,
    name,
    mac: macRes.formatted,
    pinCapacity,
    chipType,
    groupName,
  };

  if (isJsonBoolean(raw.online)) normalizedNode.online = raw.online;

  return normalizedNode;
}

function createVirtualPlaceholder(
  nodeId: number,
  groupName: string,
  createId: () => string,
  slotIndex?: number,
): Segment {
  return {
    id: createId(),
    type: "placeholder",
    pin: "",
    title: slotIndex !== undefined ? `پایه خالی ${slotIndex}` : "جایگاه خالی برد کمکی",
    group: groupName,
    isVirtual: true,
    nodeId,
  };
}

export interface CreateAuxNodeInput {
  name: string;
  mac: string;
  pinCapacity: number;
  chipType: AuxChipType;
  groupName?: string;
}

export type CreateAuxNodePlan =
  | { ok: false; errorMessage: string }
  | {
      ok: true;
      node: AuxNodeConfig;
      nextAuxNodes: AuxNodeConfig[];
      nextGroupsOrder: string[];
      nextGroupConfigs: GroupsSlice["groupConfigs"];
      nextSegments: Segment[];
      placeholdersCreated: number;
    };

/**
 * Pure domain planner for creating an Auxiliary ESP node:
 * validates MAC, uniqueness, nodeId capacity (1..16), pinCapacity (1..32),
 * registers the group in `groupsOrder`, and spawns `pinCapacity` virtual placeholders.
 */
export function planCreateAuxNode(params: {
  input: CreateAuxNodeInput;
  auxNodes: readonly AuxNodeConfig[];
  groupsOrder: readonly string[];
  groupConfigs: GroupsSlice["groupConfigs"];
  segments: readonly Segment[];
  createId: () => string;
}): CreateAuxNodePlan {
  const { input, auxNodes, groupsOrder, groupConfigs, segments, createId } = params;
  const trimmedName = truncateUtf8String(input.name, AUX_NODE_NAME_MAX_BYTES).trim();

  if (!trimmedName) {
    return { ok: false, errorMessage: "نام برد کمکی نمی‌تواند خالی باشد." };
  }

  const macValidation = parseAndValidateMac(input.mac);

  if (!macValidation.ok) {
    return { ok: false, errorMessage: macValidation.error };
  }

  if (auxNodes.some((n) => n.mac.toUpperCase() === macValidation.formatted)) {
    return {
      ok: false,
      errorMessage: `آدرس MAC ${macValidation.formatted} قبلاً برای برد کمکی دیگری ثبت شده است.`,
    };
  }

  if (
    !Number.isInteger(input.pinCapacity) ||
    input.pinCapacity < 1 ||
    input.pinCapacity > MAX_AUX_PIN_CAPACITY
  ) {
    return {
      ok: false,
      errorMessage: `ظرفیت پایه برد کمکی باید عددی صحیح بین 1 تا ${MAX_AUX_PIN_CAPACITY} باشد.`,
    };
  }

  const nodeId = allocateNextAuxNodeId(auxNodes);

  if (nodeId === null) {
    return {
      ok: false,
      errorMessage: `حداکثر ${MAX_AUX_NODES} برد کمکی پشتیبانی می‌شود.`,
    };
  }

  const desiredGroup = (input.groupName?.trim() || trimmedName).trim();

  const groupCollision =
    groupsOrder.includes(desiredGroup) || auxNodes.some((n) => n.groupName === desiredGroup);

  if (groupCollision) {
    return {
      ok: false,
      errorMessage: `گروه «${desiredGroup}» قبلاً وجود دارد؛ نام دیگری انتخاب کن.`,
    };
  }

  const chipType = resolveAuxChipType(input.chipType);

  const node: AuxNodeConfig = {
    nodeId,
    name: trimmedName,
    mac: macValidation.formatted,
    pinCapacity: input.pinCapacity,
    chipType,
    groupName: desiredGroup,
    online: false,
  };

  const placeholders: Segment[] = [];

  for (let i = 0; i < input.pinCapacity; i++) {
    placeholders.push(createVirtualPlaceholder(nodeId, desiredGroup, createId, i + 1));
  }

  const nextGroupsOrder = groupsOrder.includes(desiredGroup)
    ? [...groupsOrder]
    : [...groupsOrder, desiredGroup];

  const existingGroupCfg = groupConfigs[desiredGroup];

  const nextGroupConfigs: GroupsSlice["groupConfigs"] = {
    ...groupConfigs,
    [desiredGroup]: {
      maxCols: existingGroupCfg?.maxCols ?? Math.min(3, Math.max(1, input.pinCapacity)),
      icon: existingGroupCfg?.icon ?? "Cpu",
    },
  };

  return {
    ok: true,
    node,
    nextAuxNodes: [...auxNodes, node],
    nextGroupsOrder,
    nextGroupConfigs,
    nextSegments: [...segments, ...placeholders],
    placeholdersCreated: placeholders.length,
  };
}

export type UpdateAuxNodePlan =
  | { ok: false; errorMessage: string }
  | {
      ok: true;
      node: AuxNodeConfig;
      nextAuxNodes: AuxNodeConfig[];
      nextGroupsOrder: string[];
      nextGroupConfigs: GroupsSlice["groupConfigs"];
      nextSegments: Segment[];
    };

/**
 * Pure domain planner for editing an existing Auxiliary ESP node.
 * Preserves `nodeId`, prevents lowering `pinCapacity` below active virtual segment count,
 * syncs renamed groups across layout and segments, and adjusts virtual placeholder slots.
 */
export function planUpdateAuxNode(params: {
  nodeId: number;
  input: CreateAuxNodeInput;
  auxNodes: readonly AuxNodeConfig[];
  groupsOrder: readonly string[];
  groupConfigs: GroupsSlice["groupConfigs"];
  segments: readonly Segment[];
  createId: () => string;
}): UpdateAuxNodePlan {
  const { nodeId, input, auxNodes, groupsOrder, groupConfigs, segments, createId } = params;
  const existing = auxNodes.find((n) => n.nodeId === nodeId);

  if (!existing) {
    return { ok: false, errorMessage: "برد کمکی مورد نظر پیدا نشد." };
  }

  const trimmedName = truncateUtf8String(input.name, AUX_NODE_NAME_MAX_BYTES).trim();

  if (!trimmedName) {
    return { ok: false, errorMessage: "نام برد کمکی نمی‌تواند خالی باشد." };
  }

  const macValidation = parseAndValidateMac(input.mac);

  if (!macValidation.ok) {
    return { ok: false, errorMessage: macValidation.error };
  }

  if (
    auxNodes.some((n) => n.nodeId !== nodeId && n.mac.toUpperCase() === macValidation.formatted)
  ) {
    return {
      ok: false,
      errorMessage: `آدرس MAC ${macValidation.formatted} قبلاً برای برد کمکی دیگری ثبت شده است.`,
    };
  }

  if (
    !Number.isInteger(input.pinCapacity) ||
    input.pinCapacity < 1 ||
    input.pinCapacity > MAX_AUX_PIN_CAPACITY
  ) {
    return {
      ok: false,
      errorMessage: `ظرفیت پایه برد کمکی باید عددی صحیح بین 1 تا ${MAX_AUX_PIN_CAPACITY} باشد.`,
    };
  }

  const activeCount = getAuxNodeActiveSegmentCount(segments, nodeId);

  if (input.pinCapacity < activeCount) {
    return {
      ok: false,
      errorMessage: `این برد هم‌اکنون ${activeCount} قطعه فعال دارد؛ ظرفیت پایه نمی‌تواند کمتر از ${activeCount} باشد.`,
    };
  }

  const nextGroupName = (input.groupName?.trim() || trimmedName).trim();

  if (
    nextGroupName !== existing.groupName &&
    (groupsOrder.includes(nextGroupName) ||
      auxNodes.some((n) => n.nodeId !== nodeId && n.groupName === nextGroupName))
  ) {
    return {
      ok: false,
      errorMessage: `گروه «${nextGroupName}» قبلاً وجود دارد؛ نام دیگری انتخاب کن.`,
    };
  }

  const updatedNode: AuxNodeConfig = {
    ...existing,
    name: trimmedName,
    mac: macValidation.formatted,
    pinCapacity: input.pinCapacity,
    chipType: resolveAuxChipType(input.chipType),
    groupName: nextGroupName,
  };

  const nextAuxNodes = auxNodes.map((n) => (n.nodeId === nodeId ? updatedNode : n));

  const nextGroupsOrder = groupsOrder.map((g) => (g === existing.groupName ? nextGroupName : g));

  if (!nextGroupsOrder.includes(nextGroupName)) {
    nextGroupsOrder.push(nextGroupName);
  }

  const nextGroupConfigs = { ...groupConfigs };

  if (existing.groupName !== nextGroupName && nextGroupConfigs[existing.groupName]) {
    nextGroupConfigs[nextGroupName] = nextGroupConfigs[existing.groupName]!;
    delete nextGroupConfigs[existing.groupName];
  }

  // Rename group on matching segments
  let nextSegments = segments.map((s) =>
    s.group === existing.groupName || (s.isVirtual && s.nodeId === nodeId)
      ? { ...s, group: nextGroupName }
      : s,
  );

  // Sync virtual placeholder slots with updated pinCapacity
  const currentGroupSlots = nextSegments.filter(
    (s) => s.group === nextGroupName && (s.isVirtual || s.nodeId === nodeId),
  );

  const deficit = input.pinCapacity - currentGroupSlots.length;

  if (deficit > 0) {
    const added: Segment[] = [];

    for (let i = 0; i < deficit; i++) {
      added.push(createVirtualPlaceholder(nodeId, nextGroupName, createId));
    }

    nextSegments = [...nextSegments, ...added];
  } else if (deficit < 0) {
    let toTrim = -deficit;
    const trimmedReversed: Segment[] = [];

    for (let i = nextSegments.length - 1; i >= 0; i--) {
      const seg = nextSegments[i];
      if (!seg) continue;

      if (toTrim > 0 && seg.type === "placeholder" && seg.isVirtual && seg.nodeId === nodeId) {
        toTrim -= 1;
        continue;
      }

      trimmedReversed.push(seg);
    }

    trimmedReversed.reverse();
    nextSegments = trimmedReversed;
  }

  return {
    ok: true,
    node: updatedNode,
    nextAuxNodes,
    nextGroupsOrder,
    nextGroupConfigs,
    nextSegments,
  };
}

/**
 * Pure domain planner for removing a segment while restoring a virtual placeholder slot
 * when a virtual segment inside an existing Auxiliary ESP node group is deleted.
 */
interface RemoveSegmentWithAuxRestorePlan {
  removed: Segment | undefined;
  nextSegments: Segment[];
  restoredPlaceholder: Segment | null;
}

export function planRemoveSegmentWithAuxRestore(params: {
  id: string;
  segments: readonly Segment[];
  auxNodes: readonly AuxNodeConfig[];
  createId: () => string;
}): RemoveSegmentWithAuxRestorePlan {
  const { id, segments, auxNodes, createId } = params;
  const idx = segments.findIndex((s) => s.id === id);

  if (idx === -1) {
    return { removed: undefined, nextSegments: [...segments], restoredPlaceholder: null };
  }

  const removed = segments[idx]!;

  if (removed.type !== "placeholder" && removed.isVirtual && removed.nodeId !== undefined) {
    const ownerNode = auxNodes.find((n) => n.nodeId === removed.nodeId);

    if (ownerNode) {
      const currentSlotsInGroup = segments.filter(
        (s) => s.id !== id && (s.nodeId === ownerNode.nodeId || s.group === ownerNode.groupName),
      ).length;

      if (currentSlotsInGroup < ownerNode.pinCapacity) {
        const restoredPlaceholder = createVirtualPlaceholder(
          ownerNode.nodeId,
          removed.group || ownerNode.groupName,
          createId,
        );

        const nextSegments = [...segments];
        nextSegments[idx] = restoredPlaceholder;

        return { removed, nextSegments, restoredPlaceholder };
      }
    }
  }

  return {
    removed,
    nextSegments: segments.filter((s) => s.id !== id),
    restoredPlaceholder: null,
  };
}
