import type { CompositeDeviceKind } from "@/features/iot/services/config/types";

export interface CompositeDeviceKindMeta {
  kind: CompositeDeviceKind;
  label: string;
  shortLabel: string;
  summary: string;
  defaultIcon: string;
  defaultTitle: string;
}

export const COMPOSITE_DEVICE_KINDS: readonly CompositeDeviceKindMeta[] = [
  {
    kind: "thermostat",
    label: "ترموستات هوشمند",
    shortLabel: "ترموستات",
    summary: "سنسور دمای آنالوگ (LM35) همراه با یک یا چند خروجی گرمایش/سرمایش",
    defaultIcon: "Thermometer",
    defaultTitle: "ترموستات",
  },
  {
    kind: "smart_door",
    label: "در هوشمند",
    shortLabel: "در هوشمند",
    summary: "سنسور ورودی باز/بسته بودن در همراه با خروجی فرمان باز و بسته کردن",
    defaultIcon: "DoorOpen",
    defaultTitle: "در هوشمند",
  },
  {
    kind: "rgb_controller",
    label: "کنترلر RGB",
    shortLabel: "کنترلر RGB",
    summary: "ترکیب 3 خروجی آنالوگ (قرمز، سبز، آبی) برای کنترل یکپارچه رنگ و نور",
    defaultIcon: "Sparkles",
    defaultTitle: "کنترلر RGB",
  },
  {
    kind: "custom_bundle",
    label: "تجهیز ترکیبی سفارشی",
    shortLabel: "تجهیز سفارشی",
    summary: "تجمیع 2 یا چند قطعه مرتبط در قالب یک کارت کنترلی یکپارچه",
    defaultIcon: "Layers",
    defaultTitle: "تجهیز ترکیبی",
  },
] as const;

export interface RgbPresetColor {
  id: string;
  label: string;
  hex: string;
}

export const RGB_PRESET_COLORS: readonly RgbPresetColor[] = [
  { id: "warm", label: "آفتابی", hex: "#FFB257" },
  { id: "daylight", label: "مهتابی", hex: "#F4F8FF" },
  { id: "red", label: "قرمز", hex: "#FF3B30" },
  { id: "amber", label: "نارنجی", hex: "#FF8A00" },
  { id: "emerald", label: "سبز", hex: "#22C55E" },
  { id: "cyan", label: "فیروزه‌ای", hex: "#06B6D4" },
  { id: "blue", label: "آبی", hex: "#2563EB" },
  { id: "violet", label: "بنفش", hex: "#A855F7" },
] as const;

/** Returns metadata for a composite device kind. */
export function getCompositeDeviceKindMeta(kind: CompositeDeviceKind): CompositeDeviceKindMeta {
  for (let i = 0; i < COMPOSITE_DEVICE_KINDS.length; i++) {
    const item = COMPOSITE_DEVICE_KINDS[i];
    if (item && item.kind === kind) {
      return item;
    }
  }

  return COMPOSITE_DEVICE_KINDS[0]!;
}

/** Creates a unique composite device identifier. */
export function createCompositeDeviceId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);

  return `comp_${Date.now().toString(36)}_${randomPart}`;
}
