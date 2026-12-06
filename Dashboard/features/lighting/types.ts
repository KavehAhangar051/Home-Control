export type FlasherEffectId =
  | "sync"
  | "chase"
  | "pingpong"
  | "alternate"
  | "breathe"
  | "wave"
  | "random"
  | "strobe";

export type FlasherStopBehavior = "restore" | "off" | "keep";

export interface FlasherConfig {
  selectedSegmentIds: string[];
  effectId: FlasherEffectId;
  intervalMs: number;
  minPercent: number;
  maxPercent: number;
  durationSec: number;
  stopBehavior: FlasherStopBehavior;
}

export interface FlasherEffectMeta {
  id: FlasherEffectId;
  title: string;
  description: string;
  badge: string;
  supportsAnalogFade: boolean;
}

export const FLASHER_EFFECT_META: readonly FlasherEffectMeta[] = [
  {
    id: "sync",
    title: "فلاشر هم‌زمان",
    description: "روشن و خاموش شدن هم‌زمان همه چراغ‌های انتخاب‌شده با ریتم ثابت",
    badge: "همه با هم",
    supportsAnalogFade: false,
  },
  {
    id: "chase",
    title: "رقص نور نوبتی",
    description: "روشن شدن چراغ‌ها یکی‌یکی پشت سر هم به‌صورت چرخشی",
    badge: "تعقیبی",
    supportsAnalogFade: false,
  },
  {
    id: "pingpong",
    title: "رفت و برگشتی",
    description: "حرکت موج نور از اولین چراغ تا آخرین چراغ و برگشت به ابتدا",
    badge: "دوطرفه",
    supportsAnalogFade: false,
  },
  {
    id: "alternate",
    title: "چشمک‌زن متناوب",
    description: "جفت‌های فرد و زوج به‌صورت متناوب و معکوس روشن و خاموش می‌شوند",
    badge: "پلیسی",
    supportsAnalogFade: false,
  },
  {
    id: "breathe",
    title: "نفس‌کش نرم (دیمر)",
    description: "تغییر تدریجی شدت نور بالا و پایین (ایده‌آل برای خروجی آنالوگ PWM)",
    badge: "محوشونده",
    supportsAnalogFade: true,
  },
  {
    id: "wave",
    title: "موج نوری",
    description: "ایجاد موج سینوسی پیوسته با اختلاف فاز بین چراغ‌های روشنایی",
    badge: "موجی",
    supportsAnalogFade: true,
  },
  {
    id: "random",
    title: "مهمانی تصادفی",
    description: "الگوی پویا و غیرتکراری با تغییر تصادفی وضعیت و شدت چراغ‌ها",
    badge: "مهمانی",
    supportsAnalogFade: true,
  },
  {
    id: "strobe",
    title: "استروب سریع",
    description: "پالس‌های کوتاه و تیز نور با مکث کوتاه بین هر ضربه",
    badge: "فلاش تند",
    supportsAnalogFade: false,
  },
] as const;

export const SPEED_PRESETS = [
  { label: "خیلی تند", intervalMs: 180 },
  { label: "تند", intervalMs: 320 },
  { label: "متوسط", intervalMs: 600 },
  { label: "آرام", intervalMs: 1200 },
] as const;

export const DURATION_PRESETS = [
  { label: "پیوسته (تا توقف دستی)", seconds: 0 },
  { label: "۱۵ ثانیه", seconds: 15 },
  { label: "۳۰ ثانیه", seconds: 30 },
  { label: "۱ دقیقه", seconds: 60 },
  { label: "۳ دقیقه", seconds: 180 },
  { label: "۵ دقیقه", seconds: 300 },
] as const;

export const STOP_BEHAVIOR_OPTIONS: ReadonlyArray<{
  value: FlasherStopBehavior;
  label: string;
}> = [
  { value: "restore", label: "بازگشت به وضعیت قبل از شروع" },
  { value: "off", label: "خاموش کردن همه چراغ‌های افکت" },
  { value: "keep", label: "نگه داشتن آخرین وضعیت فعلی" },
] as const;

export const MIN_FLASHER_INTERVAL_MS = 150;
export const MAX_FLASHER_INTERVAL_MS = 2500;

export const DEFAULT_FLASHER_CONFIG: FlasherConfig = {
  selectedSegmentIds: [],
  effectId: "chase",
  intervalMs: 450,
  minPercent: 10,
  maxPercent: 100,
  durationSec: 0,
  stopBehavior: "restore",
};

