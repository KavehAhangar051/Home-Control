import { Activity, Power, Waves } from "@/components/ui/hugeicons-groups/controls";
import { Sliders } from "@/components/ui/hugeicons-groups/shell";

export type SegmentWizardType = "gpio_toggle" | "analog_output" | "input" | "analog_input";

export const WIZARD_STEP_LABELS = ["نوع قطعه", "پایه و رفتار", "نام و گروه"] as const;

export interface SegmentTypeOption {
  value: SegmentWizardType;
  label: string;
  summary: string;
  hardwareSpec: string;
  icon: typeof Power;
  titleSuggestions: readonly string[];
}

export const SEGMENT_TYPE_OPTIONS: readonly SegmentTypeOption[] = [
  {
    value: "gpio_toggle",
    label: "کلید کنترل",
    summary: "خروجی دیجیتال برای کنترل تجهیزات",
    hardwareSpec: "GPIO OUT · Digital",
    icon: Power,
    titleSuggestions: ["چراغ پذیرایی", "پمپ آب", "رله حیاط", "کولر"],
  },
  {
    value: "analog_output",
    label: "دیمر (PWM)",
    summary: "نور، فن یا دور موتور",
    hardwareSpec: "LEDC PWM · 8–12 bit",
    icon: Sliders,
    titleSuggestions: ["نور مخفی", "فن تهویه", "آباژور", "دور موتور"],
  },
  {
    value: "input",
    label: "ورودی دیجیتال",
    summary: "کلید، سنسور حرکت یا درب",
    hardwareSpec: "GPIO IN · Read-only",
    icon: Activity,
    titleSuggestions: ["سنسور درب", "سنسور حرکت", "کلید راهرو", "اعلان نشتی"],
  },
  {
    value: "analog_input",
    label: "سنسور آنالوگ",
    summary: "نور، رطوبت، گاز یا ولتاژ",
    hardwareSpec: "ADC1 · 0–3.3V",
    icon: Waves,
    titleSuggestions: ["سنسور نور", "رطوبت خاک", "کیفیت هوا", "ولتاژ باتری"],
  },
];

export function getSegmentTypeMeta(selectedType: string): SegmentTypeOption {
  return SEGMENT_TYPE_OPTIONS.find((opt) => opt.value === selectedType) ?? SEGMENT_TYPE_OPTIONS[0];
}

export function getDefaultSegmentTitle(selectedType: string, pinDisplay: string): string {
  const suffix = pinDisplay ? ` (GPIO ${pinDisplay})` : "";
  switch (selectedType) {
    case "input":
      return `ورودی دیجیتال${suffix}`;
    case "analog_output":
      return `دیمر PWM${suffix}`;
    case "analog_input":
      return `سنسور آنالوگ${suffix}`;
    default:
      return `کلید کنترل${suffix}`;
  }
}

export function formatPwmFrequency(hz: number): string {
  if (hz >= 1000) {
    const khz = hz / 1000;
    return Number.isInteger(khz) ? `${khz}kHz` : `${khz.toFixed(1)}kHz`;
  }
  return `${hz}Hz`;
}
