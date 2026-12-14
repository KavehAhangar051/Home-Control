import { memo, useMemo, useState } from "react";
import { Check, Info } from "@/components/ui/hugeicons-groups/controls";
import { Lock } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  ADC_INPUT_ONLY_PINS,
  ADC1_ALLOWED_PINS,
  isAnalogInputType,
} from "@/features/iot/utils/analogInput";
import { isAnalogOutputType, RECOMMENDED_PWM_PINS } from "@/features/iot/utils/analogOutput";
import { getEsp32PinMetadata } from "@/features/iot/utils/esp32PinMetadata";
import {
  getOccupiedHwModuleLocalPins,
  isModuleChannelSegment,
  type OccupiedModuleLocalPin,
} from "@/features/iot/utils/hwModuleUtils";
import { validateEsp32Pin } from "@/features/iot/utils/pinValidation";
import { toAsciiDigits } from "@/lib/persianText";

const RECOMMENDED_DIGITAL_OUTPUT_PINS = [
  1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 38, 39,
] as const;

const SEGMENT_TYPE_LABELS = new Map<string, string>([
  ["gpio_toggle", "خروجی دیجیتال"],
  ["analog_output", "خروجی PWM"],
  ["pwm_output", "خروجی PWM"],
  ["input", "ورودی دیجیتال"],
  ["analog_input", "ورودی آنالوگ"],
]);

const RECOMMENDED_DIGITAL_INPUT_PINS = [
  1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 38, 39,
] as const;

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
  const hwModules = useIoTStore((s) => s.hwModules);
  const [inspectedPin, setInspectedPin] = useState<number | null>(null);
  const trimmedPin = customPin.trim();

  const validation = useMemo(
    () => (trimmedPin ? validateEsp32Pin(trimmedPin, selectedType) : null),
    [trimmedPin, selectedType],
  );

  const isAnalogOutput = isAnalogOutputType(selectedType);
  const isAnalogInput = isAnalogInputType(selectedType);
  const isDigitalInput = selectedType === "input";

  const occupiedSegments = useMemo(() => {
    const pins = new Map<number, Segment>();

    for (const segment of segments) {
      if (segment.type === "placeholder" || segment.isVirtual || isModuleChannelSegment(segment))
        continue;
      const raw = segment.pin.trim();

      if (!raw) continue;
      const pin = Number(raw);

      if (Number.isInteger(pin)) pins.set(pin, segment);
    }

    return pins;
  }, [segments]);

  const occupiedByModules = useMemo(() => getOccupiedHwModuleLocalPins(hwModules), [hwModules]);
  const normalizedPin = trimmedPin ? Number(trimmedPin) : null;
  // Occupancy normalizes leading zeroes, but selection reflects the exact input text.
  const selectedPin = trimmedPin === String(normalizedPin) ? normalizedPin : null;
  const occupiedSegment = normalizedPin === null ? undefined : occupiedSegments.get(normalizedPin);
  const occupiedModule = normalizedPin === null ? undefined : occupiedByModules.get(normalizedPin);
  const isUsedPin = Boolean(occupiedSegment || occupiedModule);
  const isInvalid = Boolean(validation && !validation.isValid);
  const hasWarning = Boolean(validation?.isValid && validation.isWarning);

  const occupiedMessage = occupiedSegment
    ? `پایه GPIO ${normalizedPin} قبلاً به «${occupiedSegment.title || "قطعه دیگری"}» اختصاص یافته است.`
    : occupiedModule
      ? `پایه GPIO ${normalizedPin} توسط ماژول «${occupiedModule.module.title}» (${occupiedModule.role}) اشغال شده است.`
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

  const availableSuggestedPins = useMemo(() => {
    let free = 0;

    for (const pin of suggestedPins) {
      if (!occupiedSegments.has(pin) && !occupiedByModules.has(pin)) free++;
    }

    return free;
  }, [suggestedPins, occupiedSegments, occupiedByModules]);

  const suggestionTitle = isAnalogInput
    ? "پایه‌های مجاز ADC1 (بدون تداخل با WiFi)"
    : isAnalogOutput
      ? "پایه‌های پیشنهادی دیمر (PWM)"
      : isDigitalInput
        ? "پایه‌های پیشنهادی ورودی دیجیتال"
        : "پایه‌های ایمن و پیشنهادی ESP32-S3";

  const inspectedSegment = inspectedPin === null ? undefined : occupiedSegments.get(inspectedPin);

  const inspectedModulePin =
    inspectedPin === null ? undefined : occupiedByModules.get(inspectedPin);

  const inspectedHardwareMetadata =
    inspectedPin === null ? undefined : getEsp32PinMetadata(inspectedPin);

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor="esp32-hardware-pin"
            className="text-start text-sm font-semibold text-text-primary"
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
              ? "مثال: 1 یا 4…"
              : isAnalogOutput
                ? "مثال: 4 یا 16…"
                : isDigitalInput
                  ? "مثال: 18 یا 21…"
                  : "مثال: 14 یا 21…"
          }
          value={customPin}
          onChange={(e) => setCustomPin(toAsciiDigits(e.target.value).replace(/[^0-9]/g, ""))}
          className="h-11 font-mono text-base tabular-nums text-start placeholder:font-sans placeholder:text-sm sm:text-sm sm:placeholder:text-xs"
          dir="ltr"
        />
        {fieldError && (
          <p
            id="esp32-hardware-pin-error"
            role="alert"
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
            className="flex items-start gap-2 rounded-xl border border-warning bg-warning-soft px-3.5 py-2.5 text-xs leading-6 text-text-primary sm:text-[13px]"
          >
            <Info
              className="mt-0.5 size-4 shrink-0 text-warning"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>
              <strong>هشدار: </strong>
              {validation.message}
            </span>
          </p>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-text-secondary sm:text-[13px]">
            {suggestionTitle}
          </span>
          <span className="text-xs tabular-nums text-text-secondary">
            {availableSuggestedPins} پایه آزاد از {suggestedPins.length}
          </span>
        </div>
        <div className="flex flex-wrap gap-2" dir="ltr">
          {suggestedPins.map((pinNum) => (
            <LocalPinOption
              key={pinNum}
              pinNum={pinNum}
              isSelected={selectedPin === pinNum}
              usedSegment={occupiedSegments.get(pinNum)}
              usedModule={occupiedByModules.get(pinNum)}
              inspected={inspectedPin === pinNum}
              setInspectedPin={setInspectedPin}
              setCustomPin={setCustomPin}
              animationsEnabled={animationsEnabled}
            />
          ))}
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
                className={`rounded-md px-2 py-1 text-xs font-semibold ${inspectedSegment || inspectedModulePin ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}
              >
                {inspectedSegment || inspectedModulePin ? "اشغال‌شده" : "آزاد"}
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
                  {SEGMENT_TYPE_LABELS.get(inspectedSegment.type) || "قطعه ثبت‌شده"}
                </p>
                {inspectedSegment.group && (
                  <p>
                    <span className="font-semibold text-text-primary">گروه:</span>{" "}
                    {inspectedSegment.group}
                  </p>
                )}
                <p>
                  <span className="font-semibold text-text-primary">شناسه:</span>{" "}
                  <bdi dir="ltr" className="font-mono">
                    {inspectedSegment.id}
                  </bdi>
                </p>
              </div>
            ) : inspectedModulePin ? (
              <div className="grid gap-1 text-xs leading-5 text-text-secondary">
                <p>
                  <span className="font-semibold text-text-primary">ماژول آماده:</span>{" "}
                  {inspectedModulePin.module.title}
                </p>
                <p>
                  <span className="font-semibold text-text-primary">نقش پایه:</span>{" "}
                  {inspectedModulePin.role}
                </p>
                <p>
                  <span className="font-semibold text-text-primary">گروه:</span>{" "}
                  {inspectedModulePin.module.groupName}
                </p>
              </div>
            ) : (
              <p className="text-xs leading-5 text-text-secondary">
                این پایه در حال حاضر به قطعه دیگری اختصاص داده نشده است.
              </p>
            )}
            <div className="border-t border-border-color/70 pt-2 text-xs leading-5 text-text-secondary">
              <p className="font-semibold text-text-primary">{inspectedHardwareMetadata?.role}</p>
              {inspectedHardwareMetadata?.note && (
                <p className="mt-1">{inspectedHardwareMetadata.note}</p>
              )}
            </div>
          </div>
        )}
        {(occupiedSegments.size > 0 || occupiedByModules.size > 0) && (
          <p className="text-xs leading-5 text-text-secondary">
            پایه‌های خط‌خورده قبلاً به قطعه دیگری اختصاص داده شده‌اند و قابل انتخاب نیستند.
          </p>
        )}

        {isAnalogInput && (
          <p className="text-xs leading-6 text-text-secondary">
            در ESP32-S3 N16R8 کانال‌های ADC1 روی پایه‌های GPIO 1 تا ۱۰ قرار دارند و با WiFi تداخل
            ندارند. ولتاژ سنسور متصل‌شده باید بین ۰ تا ۳.۳ ولت باشد.
          </p>
        )}
      </div>
    </div>
  );
}

const LocalPinOption = memo(function LocalPinOption({
  pinNum,
  isSelected,
  usedSegment,
  usedModule,
  inspected,
  setInspectedPin,
  setCustomPin,
  animationsEnabled,
}: {
  pinNum: number;
  isSelected: boolean;
  usedSegment?: Segment;
  usedModule?: OccupiedModuleLocalPin;
  inspected: boolean;
  setInspectedPin: (pin: number) => void;
  setCustomPin: (pin: string) => void;
  animationsEnabled: boolean;
}) {
  const pinStr = String(pinNum);
  const isUsed = Boolean(usedSegment || usedModule);
  const isInputOnly = ADC_INPUT_ONLY_PINS.has(pinNum);

  const usedDetails = usedSegment
    ? [
        usedSegment.title || "قطعه بدون نام",
        SEGMENT_TYPE_LABELS.get(usedSegment.type) || "قطعه ثبت‌شده",
        usedSegment.group ? `گروه ${usedSegment.group}` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : usedModule
      ? `ماژول ${usedModule.module.title} (${usedModule.role})`
      : "";

  const hardwareMetadata = getEsp32PinMetadata(pinNum);

  const pinInfoLabel = [
    `GPIO ${pinStr}`,
    hardwareMetadata.role,
    isUsed ? `اشغال توسط ${usedDetails}` : "در حال حاضر آزاد",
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
      type="button"
      aria-disabled={isUsed || undefined}
      aria-pressed={isSelected}
      aria-label={pinInfoLabel}
      aria-describedby={inspected ? "esp32-pin-inspection" : undefined}
      onPointerEnter={() => setInspectedPin(pinNum)}
      onFocus={() => setInspectedPin(pinNum)}
      onClick={() => {
        setInspectedPin(pinNum);

        if (!isUsed) setCustomPin(pinStr);
      }}
      className={`relative min-h-11 min-w-11 rounded-xl border px-3 font-mono text-sm font-medium tabular-nums ${animationsEnabled ? "transition-colors" : "transition-none"} motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        isUsed
          ? "cursor-not-allowed border-input bg-bg-main text-text-muted line-through"
          : isSelected
            ? "border-accent3 bg-accent3 font-bold text-accent3-foreground"
            : "cursor-pointer border-input bg-bg-main text-text-primary hover:border-accent3 hover:bg-card-hover-bg"
      }`}
    >
      {isUsed ? (
        <Lock aria-hidden="true" className="absolute start-1 top-1 size-3" />
      ) : isSelected ? (
        <Check aria-hidden="true" strokeWidth={2.5} className="absolute start-1 top-1 size-3" />
      ) : null}
      {pinStr}
    </button>
  );

  return (
    <Tooltip>
      <TooltipTrigger render={pinButton} />
      <TooltipContent>{tooltipText}</TooltipContent>
    </Tooltip>
  );
});
