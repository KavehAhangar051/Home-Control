/**
 * @file features/iot/utils/auxNode/auxNodeMeta.ts
 * @description Protocol limits, pin-range predicates and auxiliary ESP board
 * chip metadata (labels, default capacity, suggested pins).
 */

import {
  AUX_CHIP_CODE_MAP,
  type AuxChipType,
} from "@/features/iot/services/config/types";
import { GENERATED_PROTOCOL_BOUNDS } from "@/features/iot/services/mqtt/protocol.generated";
import { isJsonNumber, isJsonString } from "@/lib/json";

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

function isAuxChipType(value: string): value is AuxChipType {
  return Object.hasOwn(AUX_CHIP_CODE_MAP, value);
}

/** Resolves a raw numeric or string chip type into a known AuxChipType. */
export function resolveAuxChipType(raw: string | number | undefined): AuxChipType {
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
