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

interface PinSelectorProps {
  customPin: string;
  setCustomPin: (val: string) => void;
  selectedType?: string;
  usedPins?: ReadonlySet<string>;
  segments: Segment[];
  validationMessage?: string;
  animationsEnabled?: boolean;
}

export default function PinSelector({
  customPin,
  setCustomPin,
  selectedType = "gpio_toggle",
  usedPins,
  segments,
  validationMessage,
  animationsEnabled = true,
}: PinSelectorProps) {
  const trimmedPin = customPin.trim();
  const validation = trimmedPin ? validateEsp32Pin(trimmedPin, selectedType) : null;
  const isAnalogOutput = isAnalogOutputType(selectedType);
  const isAnalogInput = isAnalogInputType(selectedType);
  const isDigitalInput = selectedType === "input";
  const normalizedPin = trimmedPin ? String(Number(trimmedPin)) : "";
  const occupiedSegment = normalizedPin
    ? segments.find(
        (segment) =>
          segment.type !== "placeholder" &&
          !segment.isVirtual &&
          segment.pin.trim() !== "" &&
          String(Number(segment.pin.trim())) === normalizedPin,
      )
    : undefined;
  const isUsedPin = Boolean(occupiedSegment || (normalizedPin && usedPins?.has(normalizedPin)));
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

  const availableSuggestedPins = suggestedPins.filter((pin) => !usedPins?.has(String(pin))).length;

  const suggestionTitle = isAnalogInput
    ? "پایه‌های مجاز ADC1 (بدون تداخل با WiFi)"
    : isAnalogOutput
      ? "پایه‌های پیشنهادی دیمر (PWM)"
      : isDigitalInput
        ? "پایه‌های پیشنهادی ورودی دیجیتال"
        : "پایه‌های ایمن و پیشنهادی ESP32";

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
            <Info className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={1.75} aria-hidden="true" />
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
            const usedSegment = segments.find(
              (segment) =>
                segment.type !== "placeholder" &&
                !segment.isVirtual &&
                segment.pin.trim() !== "" &&
                String(Number(segment.pin.trim())) === pinStr,
            );
            const isUsed = Boolean(usedSegment || usedPins?.has(pinStr));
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
            const tooltipText = isUsed
              ? `GPIO ${pinStr} اشغال است${usedDetails ? ` — ${usedDetails}` : ""}`
              : isInputOnly
                ? `GPIO ${pinStr} (فقط ورودی — ایده‌آل برای سنسور)`
                : `انتخاب GPIO ${pinStr}`;

            const pinButton = (
              <button
                key={pinNum}
                type="button"
                disabled={isUsed}
                aria-pressed={isSelected}
                aria-label={tooltipText}
                onClick={() => setCustomPin(pinStr)}
                className={`min-h-11 min-w-11 rounded-xl border px-3 font-mono text-sm font-medium tabular-nums ${animationsEnabled ? "transition-colors" : "transition-none"} motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                  isSelected
                    ? "border-accent3 bg-accent3 font-bold text-accent3-foreground"
                    : isUsed
                      ? "cursor-not-allowed border-border-color/60 bg-bg-main text-text-muted/45 line-through"
                      : "cursor-pointer border-border-color bg-bg-main text-text-primary hover:border-accent3/60 hover:bg-card-hover-bg"
                }`}
              >
                {pinStr}
              </button>
            );

            const trigger = isUsed ? (
              <span
                tabIndex={0}
                aria-label={tooltipText}
                className="inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                {pinButton}
              </span>
            ) : pinButton;

            return (
              <Tooltip key={pinNum}>
                <TooltipTrigger render={trigger} />
                <TooltipContent>{tooltipText}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
        {usedPins && usedPins.size > 0 && (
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
