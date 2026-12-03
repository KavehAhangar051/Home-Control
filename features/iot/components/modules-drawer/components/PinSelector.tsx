import { useState } from "react";
import { Info } from "@/components/ui/hugeicons-groups/controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ADC1_ALLOWED_PINS,
  ADC_INPUT_ONLY_PINS,
  isAnalogInputType,
} from "@/features/iot/utils/analogInput";
import { isAnalogOutputType, RECOMMENDED_PWM_PINS } from "@/features/iot/utils/analogOutput";
import { validateEsp32Pin } from "@/features/iot/utils/pinValidation";
import { toAsciiDigits } from "@/lib/persianText";
import type { Segment } from "../core/types";

const RECOMMENDED_DIGITAL_OUTPUT_PINS = [
  4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33,
] as const;

const SEGMENT_TYPE_LABELS: Record<string, string> = {
  gpio_toggle: "خروجی دیجیتال",
  analog_output: "خروجی PWM",
  pwm_output: "خروجی PWM",
  input: "ورودی دیجیتال",
  analog_input: "ورودی آنالوگ",
};

const RECOMMENDED_DIGITAL_INPUT_PINS = [
  34, 35, 36, 39, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33,
] as const;
interface PinHardwareMetadata {
  role: string;
  note?: string;
}

const PIN_HARDWARE_METADATA: Readonly<Record<number, PinHardwareMetadata>> = {
  0: {
    role: "ADC2_CH1 · پایه راه‌اندازی (Strapping)",
    note: "سطح این پایه هنگام روشن‌شدن برد خوانده می‌شود و اتصال نامناسب می‌تواند بوت را مختل کند.",
  },
  1: {
    role: "UART0 TX · ارسال سریال",
    note: "به‌صورت پیش‌فرض برای ارسال گزارش و ارتباط سریال استفاده می‌شود.",
  },
  2: {
    role: "ADC2_CH2 · RTC_GPIO12 · پایه راه‌اندازی",
    note: "هنگام بوت نقش Strapping دارد؛ همچنین ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  3: {
    role: "UART0 RX · دریافت سریال",
    note: "به‌صورت پیش‌فرض برای دریافت داده و ارتباط سریال استفاده می‌شود.",
  },
  4: {
    role: "ADC2_CH0 · RTC_GPIO10",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  5: {
    role: "پایه راه‌اندازی (Strapping)",
    note: "بار الکتریکی متصل به این پایه می‌تواند روی وضعیت راه‌اندازی برد اثر بگذارد.",
  },
  12: {
    role: "ADC2_CH5 · JTAG · پایه راه‌اندازی",
    note: "برای تنظیمات بوت و دیباگ JTAG کاربرد دارد؛ پیش از اتصال سخت‌افزار جانبی بررسی شود.",
  },
  13: { role: "ADC2_CH4 · JTAG", note: "یکی از پایه‌های رابط دیباگ JTAG است." },
  14: { role: "ADC2_CH6 · JTAG", note: "یکی از پایه‌های رابط دیباگ JTAG است." },
  15: {
    role: "ADC2_CH3 · JTAG · پایه راه‌اندازی",
    note: "هم‌زمان نقش Strapping و JTAG دارد؛ اتصال جانبی ممکن است روی بوت یا دیباگ اثر بگذارد.",
  },
  16: {
    role: "GPIO عمومی · وابسته به ماژول",
    note: "در بعضی ماژول‌های ESP32 برای PSRAM استفاده می‌شود؛ سازگاری را با مدل دقیق ماژول بررسی کنید.",
  },
  17: {
    role: "GPIO عمومی · وابسته به ماژول",
    note: "در بعضی ماژول‌های ESP32 برای PSRAM استفاده می‌شود؛ سازگاری را با مدل دقیق ماژول بررسی کنید.",
  },
  18: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  19: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  21: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  22: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  23: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  25: {
    role: "ADC2_CH8 · RTC_GPIO6",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  26: {
    role: "ADC2_CH9 · RTC_GPIO7",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  27: {
    role: "ADC2_CH7 · RTC_GPIO17",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  32: { role: "ADC1_CH4 · RTC_GPIO9" },
  33: { role: "ADC1_CH5 · RTC_GPIO8" },
  34: {
    role: "ADC1_CH6 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
  35: {
    role: "ADC1_CH7 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
  36: {
    role: "ADC1_CH0 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
  39: {
    role: "ADC1_CH3 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
};

function getPinHardwareMetadata(pin: number): PinHardwareMetadata {
  return PIN_HARDWARE_METADATA[pin] ?? { role: "GPIO عمومی" };
}

interface PinSelectorProps {
  customPin: string;
  setCustomPin: (val: string) => void;
  selectedType?: string;
  segments: Segment[];
  validationMessage?: string;
  animationsEnabled?: boolean;
}

export default function PinSelector({
  customPin,
  setCustomPin,
  selectedType = "gpio_toggle",
  segments,
  validationMessage,
  animationsEnabled = true,
}: PinSelectorProps) {
  const [inspectedPin, setInspectedPin] = useState<number | null>(null);
  const trimmedPin = customPin.trim();
  const validation = trimmedPin ? validateEsp32Pin(trimmedPin, selectedType) : null;
  const isAnalogOutput = isAnalogOutputType(selectedType);
  const isAnalogInput = isAnalogInputType(selectedType);
  const isDigitalInput = selectedType === "input";
  const occupiedSegments = new Map<string, Segment>();

  for (const segment of segments) {
    if (segment.type === "placeholder" || segment.isVirtual || !segment.pin.trim()) continue;

    const pinNumber = Number(segment.pin.trim());

    if (Number.isInteger(pinNumber)) {
      occupiedSegments.set(String(pinNumber), segment);
    }
  }

  const normalizedPin = trimmedPin ? String(Number(trimmedPin)) : "";
  const occupiedSegment = occupiedSegments.get(normalizedPin);
  const isUsedPin = Boolean(occupiedSegment);
  const isInvalid = Boolean(validation && !validation.isValid);
  const hasWarning = Boolean(validation?.isValid && validation.isWarning);
  const occupiedMessage = occupiedSegment
    ? `پایه GPIO ${normalizedPin} قبلاً به «${occupiedSegment.title || "قطعه دیگری"}» اختصاص یافته است.`
    : isUsedPin
      ? `پایه GPIO ${normalizedPin} قبلاً استفاده شده است.`
      : undefined;
  const fieldError =
    validationMessage || occupiedMessage || (isInvalid ? validation?.message : undefined);

  const pinDescribedBy = [
    fieldError ? "esp32-hardware-pin-error" : null,
    hasWarning ? "esp32-hardware-pin-warning" : null,
  ]
    .filter(Boolean)
    .join(" ");

  const suggestedPins: readonly number[] = isAnalogInput
    ? ADC1_ALLOWED_PINS
    : isAnalogOutput
      ? RECOMMENDED_PWM_PINS
      : isDigitalInput
        ? RECOMMENDED_DIGITAL_INPUT_PINS
        : RECOMMENDED_DIGITAL_OUTPUT_PINS;

  const availableSuggestedPins = suggestedPins.filter(
    (pin) => !occupiedSegments.has(String(pin)),
  ).length;

  const suggestionTitle = isAnalogInput
    ? "پایه‌های مجاز ADC1 (بدون تداخل با WiFi)"
    : isAnalogOutput
      ? "پایه‌های پیشنهادی دیمر (PWM)"
      : isDigitalInput
        ? "پایه‌های پیشنهادی ورودی دیجیتال"
        : "پایه‌های ایمن و پیشنهادی ESP32";
  const inspectedSegment =
    inspectedPin === null ? undefined : occupiedSegments.get(String(inspectedPin));
  const inspectedHardwareMetadata =
    inspectedPin === null ? undefined : getPinHardwareMetadata(inspectedPin);

  return (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor="esp32-hardware-pin"
            className="text-start text-sm font-bold text-text-primary"
          >
            شماره پایه سخت‌افزاری (GPIO)
          </Label>
        </div>

        <Input
          id="esp32-hardware-pin"
          name="segment-local-gpio"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(fieldError) || undefined}
          aria-describedby={pinDescribedBy || undefined}
          placeholder={
            isAnalogInput
              ? "مثال: 34 یا 32…"
              : isAnalogOutput
                ? "مثال: 16 یا 25…"
                : isDigitalInput
                  ? "مثال: 34 یا 18…"
                  : "مثال: 14 یا 23…"
          }
          value={customPin}
          onChange={(e) => setCustomPin(toAsciiDigits(e.target.value).replace(/[^0-9]/g, ""))}
          className="h-11 font-mono text-base tabular-nums text-start placeholder:font-sans placeholder:text-sm sm:text-sm sm:placeholder:text-xs"
          dir="ltr"
        />
        {fieldError && (
          <p
            id="esp32-hardware-pin-error"
            className="flex items-start gap-2 text-xs leading-6 text-destructive sm:text-[13px]"
          >
            <Info className="mt-1 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{fieldError}</span>
          </p>
        )}

        {hasWarning && validation && (
          <p
            id="esp32-hardware-pin-warning"
            role="status"
            className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-xs leading-6 text-text-primary sm:text-[13px]"
          >
            <Info
              className="mt-0.5 size-4 shrink-0 text-warning"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{validation.message}</span>
          </p>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-text-secondary sm:text-[13px]">
            {suggestionTitle}
          </span>
          <span className="text-[11px] tabular-nums text-text-muted sm:text-xs">
            {availableSuggestedPins} پایه آزاد از {suggestedPins.length}
          </span>
        </div>
        <div className="flex flex-wrap gap-2" dir="ltr">
          {suggestedPins.map((pinNum) => {
            const pinStr = String(pinNum);
            const isSelected = trimmedPin === pinStr;
            const usedSegment = occupiedSegments.get(pinStr);
            const isUsed = Boolean(usedSegment);
            const isInputOnly = ADC_INPUT_ONLY_PINS.has(pinNum);

            const usedDetails = usedSegment
              ? [
                  usedSegment.title || "قطعه بدون نام",
                  SEGMENT_TYPE_LABELS[usedSegment.type] || "قطعه ثبت‌شده",
                  usedSegment.group ? `گروه ${usedSegment.group}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "";
            const hardwareMetadata = getPinHardwareMetadata(pinNum);
            const pinInfoLabel = [
              `GPIO ${pinStr}`,
              hardwareMetadata.role,
              usedSegment
                ? `اشغال توسط ${usedSegment.title || "قطعه بدون نام"}، ${SEGMENT_TYPE_LABELS[usedSegment.type] || "قطعه ثبت‌شده"}`
                : "در حال حاضر آزاد",
              hardwareMetadata.note,
            ]
              .filter(Boolean)
              .join(" · ");
            const tooltipText = isUsed
              ? `GPIO ${pinStr} اشغال است — ${usedDetails}`
              : isInputOnly
                ? `GPIO ${pinStr} (فقط ورودی — ایده‌آل برای سنسور)`
                : `انتخاب GPIO ${pinStr}`;

            const pinButton = (
              <button
                key={pinNum}
                type="button"
                aria-disabled={isUsed || undefined}
                aria-pressed={isSelected}
                aria-label={pinInfoLabel}
                aria-describedby={inspectedPin === pinNum ? "esp32-pin-inspection" : undefined}
                onPointerEnter={() => setInspectedPin(pinNum)}
                onFocus={() => setInspectedPin(pinNum)}
                onClick={() => {
                  setInspectedPin(pinNum);
                  if (!isUsed) setCustomPin(pinStr);
                }}
                className={`min-h-11 min-w-11 rounded-xl border px-3 font-mono text-sm font-medium tabular-nums ${animationsEnabled ? "transition-colors" : "transition-none"} motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                  isUsed
                    ? "cursor-not-allowed border-border-color/60 bg-bg-main text-text-muted/45 line-through"
                    : isSelected
                      ? "border-accent3 bg-accent3 font-bold text-accent3-foreground"
                      : "cursor-pointer border-border-color bg-bg-main text-text-primary hover:border-accent3/60 hover:bg-card-hover-bg"
                }`}
              >
                {pinStr}
              </button>
            );

            return (
              <Tooltip key={pinNum}>
                <TooltipTrigger render={pinButton} />
                <TooltipContent>{tooltipText}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
        {inspectedPin !== null && (
          <div
            id="esp32-pin-inspection"
            className="space-y-2 rounded-xl border border-border-color bg-card-bg-solid px-3.5 py-3 text-start"
            dir="rtl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="font-mono text-sm font-bold tabular-nums text-text-primary"
                dir="ltr"
              >
                GPIO {inspectedPin}
              </span>
              <span
                className={`rounded-md px-2 py-1 text-[11px] font-semibold ${occupiedSegments.has(String(inspectedPin)) ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}
              >
                {occupiedSegments.has(String(inspectedPin)) ? "اشغال‌شده" : "آزاد"}
              </span>
            </div>
            {inspectedSegment ? (
              <div className="grid gap-1 text-xs leading-5 text-text-secondary">
                <p>
                  <span className="font-semibold text-text-primary">قطعه:</span>{" "}
                  {inspectedSegment.title || "بدون نام"}
                </p>
                <p>
                  <span className="font-semibold text-text-primary">نوع:</span>{" "}
                  {SEGMENT_TYPE_LABELS[inspectedSegment.type] || "قطعه ثبت‌شده"}
                </p>
                {inspectedSegment.group && (
                  <p>
                    <span className="font-semibold text-text-primary">گروه:</span> {inspectedSegment.group}
                  </p>
                )}
                <p>
                  <span className="font-semibold text-text-primary">شناسه:</span>{" "}
                  <bdi dir="ltr" className="font-mono">
                    {inspectedSegment.id}
                  </bdi>
                </p>
              </div>
            ) : (
              <p className="text-xs leading-5 text-text-secondary">
                این پایه در حال حاضر به قطعه دیگری اختصاص داده نشده است.
              </p>
            )}
            <div className="border-t border-border-color/70 pt-2 text-xs leading-5 text-text-secondary">
              <p className="font-semibold text-text-primary">
                {inspectedHardwareMetadata?.role}
              </p>
              {inspectedHardwareMetadata?.note && (
                <p className="mt-1">{inspectedHardwareMetadata.note}</p>
              )}
            </div>
          </div>
        )}
        {occupiedSegments.size > 0 && (
          <p className="text-xs leading-5 text-text-secondary">
            پایه‌های خط‌خورده قبلاً به قطعه دیگری اختصاص داده شده‌اند و قابل انتخاب نیستند.
          </p>
        )}

        {isAnalogInput && (
          <p className="text-xs leading-6 text-text-secondary">
            GPIOهای ۳۴، ۳۵، ۳۶ و ۳۹ فقط ورودی‌اند و مقاومت Pull-up/Pull-down داخلی ندارند. ولتاژ
            سنسور متصل‌شده باید بین ۰ تا ۳.۳ ولت باشد.
          </p>
        )}
      </div>
    </div>
  );
}
