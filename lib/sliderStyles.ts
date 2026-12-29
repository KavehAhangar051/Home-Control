export type SliderVariant =
  | "range"
  | "inline"
  | "fluid"
  | "wave"
  | "bubble"
  | "elastic"
  | "ruler";

export type SliderStylePreference = "auto" | SliderVariant;

export const DEFAULT_SLIDER_STYLE: SliderStylePreference = "auto";

export interface SliderStyleOption {
  id: SliderStylePreference;
  title: string;
  englishName: string;
  description: string;
  isDefault?: boolean;
}

export const SLIDER_STYLE_OPTIONS: readonly SliderStyleOption[] = [
  {
    id: "auto",
    title: "خودکار",
    englishName: "Auto",
    description: "انتخاب هوشمند بهترین ظاهر متناسب با هر کارت و کنترل",
    isDefault: true,
  },
  {
    id: "range",
    title: "کلاسیک",
    englishName: "Range",
    description: "اسلایدر دقیق و ساده با درجه‌بندی خوانا",
  },
  {
    id: "inline",
    title: "خطی",
    englishName: "Inline",
    description: "نوار فشرده با نمایش برچسب و مقدار در یک ردیف",
  },
  {
    id: "fluid",
    title: "سیال",
    englishName: "Fluid",
    description: "پر شدن نرم و روان با انیمیشن پیوسته",
  },
  {
    id: "wave",
    title: "موجی",
    englishName: "Wave",
    description: "ستون‌های صوتی تعاملی برای تنظیم سریع",
  },
  {
    id: "bubble",
    title: "حبابی",
    englishName: "Bubble",
    description: "نشانگر شناور مقدار بالای دستگیره",
  },
  {
    id: "elastic",
    title: "کشسان",
    englishName: "Elastic",
    description: "حرکت فنری و بازخورد کششی در لبه‌ها",
  },
  {
    id: "ruler",
    title: "خط‌کش",
    englishName: "Ruler",
    description: "مقیاس مدرج پیمایشی برای دقت بالا",
  },
];

const VALID_SLIDER_STYLES = new Set<string>(SLIDER_STYLE_OPTIONS.map((o) => o.id));

export function resolveSliderStyle(value?: string | null): SliderStylePreference {
  if (value && VALID_SLIDER_STYLES.has(value)) {
    return value as SliderStylePreference;
  }
  return DEFAULT_SLIDER_STYLE;
}

export function resolveEffectiveSliderVariant(
  preference: SliderStylePreference,
  defaultVariant: SliderVariant,
): SliderVariant {
  return preference === "auto" ? defaultVariant : preference;
}
