import type { BusCodeItem, BusConfigItem, BusRuleItem } from "./busFrames";

export type BusPresetId = "sim800" | "dfplayer" | "pcf8574";

export interface BusPresetSummary {
  id: BusPresetId;
  title: string;
  protocol: "UART" | "I2C";
  description: string;
}

export interface MaterializedBusPreset {
  bus: BusConfigItem;
  codes: BusCodeItem[];
  rules: BusRuleItem[];
}

export const BUS_PRESETS: readonly BusPresetSummary[] = [
  {
    id: "sim800",
    title: "SIM800 (پیامک و تماس)",
    protocol: "UART",
    description: "باس UART 9600 با جداکننده خط، دستورات AT پایه و الگوی دریافت RING / OK / ERROR.",
  },
  {
    id: "dfplayer",
    title: "DFPlayer Mini (پخش صوت)",
    protocol: "UART",
    description: "باس UART 9600 با فریم شروع/پایان 0x7E..0xEF و کدهای پخش، توقف، بعدی و ولوم.",
  },
  {
    id: "pcf8574",
    title: "PCF8574 (اکپندر I2C)",
    protocol: "I2C",
    description: "باس I2C 100kHz آدرس 0x20 با کدهای خاموش/روشن و Polling ورودی هر 250ms.",
  },
] as const;

export interface PresetIdAllocator {
  nextBusId: () => number;
  nextCodeIds: (count: number) => number[];
  nextRuleId: () => number;
}

/**
 * Generates generic BusConfig, BusCode, and BusRule entries for a popular module preset
 * without hardcoding any module-specific logic inside the ESP32 firmware.
 */
export function buildBusPreset(
  presetId: BusPresetId,
  allocator: PresetIdAllocator,
): MaterializedBusPreset | null {
  const busId = allocator.nextBusId();

  if (busId < 0) return null;

  if (presetId === "sim800") {
    const cIds = allocator.nextCodeIds(6);

    if (cIds.length < 6 || cIds.some((id) => id < 0)) return null;

    const ruleId = allocator.nextRuleId();

    const bus: BusConfigItem = {
      busId,
      label: "SIM800 (GSM)",
      kind: 0,
      enabled: true,
      uartFrameMode: 0,
      pins: [16, 17, -1, -1],
      param: 9600,
    };

    const codes: BusCodeItem[] = [
      {
        codeId: cIds[0]!,
        busId,
        label: "بررسی ماژول (AT)",
        direction: 1,
        encoding: 1,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "AT\\r\\n",
      },
      {
        codeId: cIds[1]!,
        busId,
        label: "حالت متنی SMS",
        direction: 1,
        encoding: 1,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "AT+CMGF=1\\r\\n",
      },
      {
        codeId: cIds[2]!,
        busId,
        label: "قطع تماس (ATH)",
        direction: 1,
        encoding: 1,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "ATH\\r\\n",
      },
      {
        codeId: cIds[3]!,
        busId,
        label: "دریافت زنگ (RING)",
        direction: 0,
        encoding: 1,
        enabled: true,
        matchMode: 1,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "RING",
      },
      {
        codeId: cIds[4]!,
        busId,
        label: "پاسخ OK",
        direction: 0,
        encoding: 1,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "OK",
      },
      {
        codeId: cIds[5]!,
        busId,
        label: "پاسخ ERROR",
        direction: 0,
        encoding: 1,
        enabled: true,
        matchMode: 1,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "ERROR",
      },
    ];

    const rules: BusRuleItem[] =
      ruleId >= 0
        ? [
            {
              ruleId,
              label: "هشدار تماس ورودی SIM800",
              busId,
              codeId: cIds[3]!,
              enabled: false,
              actionKind: 0,
              targetId: 2,
              actionParam: 2,
              delaySec: 0,
              logicOr: false,
              conditions: [],
            },
          ]
        : [];

    return { bus, codes, rules };
  }

  if (presetId === "dfplayer") {
    const cIds = allocator.nextCodeIds(5);

    if (cIds.length < 5 || cIds.some((id) => id < 0)) return null;

    const bus: BusConfigItem = {
      busId,
      label: "DFPlayer Mini",
      kind: 0,
      enabled: true,
      uartFrameMode: 1,
      pins: [16, 17, -1, -1],
      param: 9600,
    };

    const codes: BusCodeItem[] = [
      {
        codeId: cIds[0]!,
        busId,
        label: "پخش ترک 1",
        direction: 1,
        encoding: 0,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "7E FF 06 03 00 00 01 FE F7 EF",
      },
      {
        codeId: cIds[1]!,
        busId,
        label: "توقف موقت (Pause)",
        direction: 1,
        encoding: 0,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "7E FF 06 0E 00 00 00 FE ED EF",
      },
      {
        codeId: cIds[2]!,
        busId,
        label: "ترک بعدی (Next)",
        direction: 1,
        encoding: 0,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "7E FF 06 01 00 00 00 FE FA EF",
      },
      {
        codeId: cIds[3]!,
        busId,
        label: "ولوم متوسط (20)",
        direction: 1,
        encoding: 0,
        enabled: true,
        matchMode: 0,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "7E FF 06 06 00 00 14 FE E1 EF",
      },
      {
        codeId: cIds[4]!,
        busId,
        label: "پایان پخش ترک",
        direction: 0,
        encoding: 0,
        enabled: true,
        matchMode: 2,
        targetAddr: 0,
        regAddr: 0,
        readLen: 0,
        pollIntervalMs: 0,
        payloadText: "7E FF 06 3D",
      },
    ];

    return { bus, codes, rules: [] };
  }

  // PCF8574 I2C 8-bit expander
  const cIds = allocator.nextCodeIds(3);

  if (cIds.length < 3 || cIds.some((id) => id < 0)) return null;

  const bus: BusConfigItem = {
    busId,
    label: "PCF8574 (I2C 0x20)",
    kind: 1,
    enabled: true,
    uartFrameMode: 0,
    pins: [8, 9, -1, -1],
    param: 100000,
  };

  const codes: BusCodeItem[] = [
    {
      codeId: cIds[0]!,
      busId,
      label: "روشن کردن همه خروجی‌ها",
      direction: 1,
      encoding: 0,
      enabled: true,
      matchMode: 0,
      targetAddr: 0x20,
      regAddr: 0,
      readLen: 0,
      pollIntervalMs: 0,
      payloadText: "00",
    },
    {
      codeId: cIds[1]!,
      busId,
      label: "خاموش کردن همه خروجی‌ها",
      direction: 1,
      encoding: 0,
      enabled: true,
      matchMode: 0,
      targetAddr: 0x20,
      regAddr: 0,
      readLen: 0,
      pollIntervalMs: 0,
      payloadText: "FF",
    },
    {
      codeId: cIds[2]!,
      busId,
      label: "Polling ورودی بیت 0",
      direction: 0,
      encoding: 0,
      enabled: true,
      matchMode: 0,
      targetAddr: 0x20,
      regAddr: 0,
      readLen: 1,
      pollIntervalMs: 250,
      payloadText: "FE",
    },
  ];

  return { bus, codes, rules: [] };
}
