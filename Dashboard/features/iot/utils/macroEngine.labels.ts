import type {
  MacroAnalogOutputOperator,
  MacroConditionParameter,
  MacroNumericOperator,
} from "@/features/iot/services/config/types";

export const MACRO_CONDITION_PARAMETER_META: ReadonlyArray<{
  id: MacroConditionParameter;
  label: string;
  hint: string;
}> = [
  {
    id: "time_range",
    label: "زمان کلیک شدن دکمه",
    hint: "بررسی ساعت (و در صورت نیاز روزهای هفته) هنگام کلیک",
  },
  {
    id: "digital_input",
    label: "وضعیت ورودی دیجیتال",
    hint: "بررسی فعال یا غیرفعال بودن یک کلید/سنسور دیجیتال",
  },
  {
    id: "input_event",
    label: "رخداد اخیر ورودی دیجیتال (y ثانیه قبل)",
    hint: "بررسی اینکه یک ورودی دیجیتال در چند ثانیه قبل فعال/کلیک شده باشد",
  },
  {
    id: "analog_input",
    label: "وضعیت ورودی آنالوگ (ADC)",
    hint: "مقایسه مقدار زنده سنسور آنالوگ بر حسب درصد یا عدد خام",
  },
  {
    id: "digital_output",
    label: "وضعیت خروجی دیجیتال",
    hint: "بررسی روشن یا خاموش بودن یک رله/خروجی دیجیتال",
  },
  {
    id: "analog_output",
    label: "وضعیت خروجی آنالوگ (PWM)",
    hint: "بررسی وضعیت یا میزان شدت زنده یک خروجی آنالوگ PWM",
  },
];

export const MACRO_NUMERIC_OPERATOR_LABELS: ReadonlyArray<{
  value: MacroNumericOperator;
  label: string;
}> = [
  { value: "gt", label: "بیشتر از (>)" },
  { value: "gte", label: "بیشتر یا مساوی (≥)" },
  { value: "lt", label: "کمتر از (<)" },
  { value: "lte", label: "کمتر یا مساوی (≤)" },
  { value: "eq", label: "برابر با (=)" },
  { value: "between", label: "داخل بازه (بین دو مقدار)" },
  { value: "outside", label: "خارج از بازه" },
];

export const MACRO_ANALOG_OUTPUT_OPERATOR_LABELS: ReadonlyArray<{
  value: MacroAnalogOutputOperator;
  label: string;
}> = [
  { value: "is_on", label: "روشن باشد" },
  { value: "is_off", label: "خاموش باشد" },
  ...MACRO_NUMERIC_OPERATOR_LABELS,
];

export const MACRO_WEEKDAY_OPTIONS: ReadonlyArray<{
  day: number;
  shortLabel: string;
  label: string;
}> = [
  { day: 6, shortLabel: "ش", label: "شنبه" },
  { day: 0, shortLabel: "ی", label: "یکشنبه" },
  { day: 1, shortLabel: "د", label: "دوشنبه" },
  { day: 2, shortLabel: "س", label: "سه‌شنبه" },
  { day: 3, shortLabel: "چ", label: "چهارشنبه" },
  { day: 4, shortLabel: "پ", label: "پنج‌شنبه" },
  { day: 5, shortLabel: "ج", label: "جمعه" },
];
