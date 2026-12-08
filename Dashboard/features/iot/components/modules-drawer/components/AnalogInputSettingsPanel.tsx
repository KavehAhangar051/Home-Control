"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AnalogInputInterpretationConfig } from "@/features/iot/utils/analogInput";
import {
  analogInputDisplayDeltaToRawValue,
  analogInputRawDeltaToDisplayValue,
  getAdcMaxValue,
  MAX_ADC_SAMPLE_INTERVAL_MS,
  MIN_ADC_DELTA_THRESHOLD,
  MIN_ADC_SAMPLE_INTERVAL_MS,
} from "@/features/iot/utils/analogInput";

interface AnalogInputSettingsPanelProps {
  adcResolution: number;
  onResolutionChange: (resolution: number) => void;
  adcSampleIntervalMs: number;
  setAdcSampleIntervalMs: (value: number) => void;
  adcDeltaThreshold: number;
  setAdcDeltaThreshold: (value: number) => void;
  analogInputSource: "sensor" | "resistor";
  setAnalogInputSource: (value: "sensor" | "resistor") => void;
  interpretation: AnalogInputInterpretationConfig;
  setInterpretation: (value: AnalogInputInterpretationConfig) => void;
}

export default function AnalogInputSettingsPanel({
  adcResolution,
  onResolutionChange,
  adcSampleIntervalMs,
  setAdcSampleIntervalMs,
  adcDeltaThreshold,
  setAdcDeltaThreshold,
  analogInputSource,
  setAnalogInputSource,
  interpretation,
  setInterpretation,
}: AnalogInputSettingsPanelProps) {
  const maxValue = getAdcMaxValue(adcResolution);
  const usesLm35 = analogInputSource === "sensor" && interpretation.model === "lm35";

  const deltaDisplayValue = usesLm35
    ? analogInputRawDeltaToDisplayValue(adcDeltaThreshold, interpretation, adcResolution)
    : adcDeltaThreshold;

  const deltaDisplayMax = usesLm35
    ? Math.min(150, analogInputRawDeltaToDisplayValue(maxValue, interpretation, adcResolution))
    : maxValue;

  return (
    <section className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="analog-input-source" className="text-sm font-semibold text-text-primary">
          چه چیزی به این ورودی متصل می‌کنید؟
        </Label>
        <Select
          id="analog-input-source"
          name="analog-input-source"
          value={analogInputSource}
          onChange={(event) => {
            const nextSource = event.target.value;

            if (nextSource !== "sensor" && nextSource !== "resistor") return;
            setAnalogInputSource(nextSource);

            if (nextSource === "resistor") {
              setInterpretation({ ...interpretation, model: "raw" });
            }
          }}
          className="h-11 font-sans text-base sm:text-sm"
        >
          <option value="sensor" className="bg-card-bg-solid">
            سنسور آنالوگ
          </option>
          <option value="resistor" className="bg-card-bg-solid">
            مقاومت معمولی
          </option>
        </Select>
        <p className="text-xs leading-5 text-text-secondary">
          این انتخاب فقط برای تفسیر مقدار در داشبورد است و تنظیمات یا رفتار ESP32 را تغییر نمی‌دهد.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 @container @min-[480px]:grid-cols-2">
        {analogInputSource === "sensor" && (
          <div className="space-y-2">
            <Label
              htmlFor="analog-sensor-model"
              className="text-sm font-semibold text-text-primary"
            >
              مدل سنسور
            </Label>
            <Select
              id="analog-sensor-model"
              name="analog-sensor-model"
              value={interpretation.model}
              onChange={(event) =>
                setInterpretation({
                  ...interpretation,
                  model:
                    event.target.value === "lm35"
                      ? "lm35"
                      : event.target.value === "ldr"
                        ? "ldr"
                        : "raw",
                })
              }
              className="h-11 font-sans text-base sm:text-sm"
            >
              <option value="raw" className="bg-card-bg-solid">
                سنسور عمومی (مقدار خام ADC)
              </option>
              <option value="lm35" className="bg-card-bg-solid">
                LM35 — دما
              </option>
              <option value="ldr" className="bg-card-bg-solid">
                LDR — شدت نور
              </option>
            </Select>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="analog-display-mode" className="text-sm font-semibold text-text-primary">
            نحوه نمایش مقدار
          </Label>
          <Select
            id="analog-display-mode"
            name="analog-display-mode"
            value={interpretation.displayMode}
            onChange={(event) =>
              setInterpretation({
                ...interpretation,
                displayMode: event.target.value === "gauge" ? "gauge" : "text",
              })
            }
            className="h-11 font-sans text-base sm:text-sm"
          >
            <option value="text" className="bg-card-bg-solid">
              متنی
            </option>
            <option value="gauge" className="bg-card-bg-solid">
              Gauge
            </option>
          </Select>
        </div>
      </div>

      {analogInputSource === "sensor" &&
        interpretation.model === "lm35" &&
        interpretation.displayMode === "gauge" && (
          <div className="space-y-3 rounded-xl border border-border-color bg-bg-primary p-3.5">
            <h3 className="text-sm font-semibold text-text-primary">شخصی‌سازی Gauge دما</h3>
            <div className="grid grid-cols-1 gap-3 @min-[420px]:grid-cols-2">
              <div className="space-y-1.5">
                <Label
                  htmlFor="lm35-gauge-title"
                  className="text-xs font-medium text-text-secondary"
                >
                  عنوان داخل Gauge
                </Label>
                <Input
                  id="lm35-gauge-title"
                  value={interpretation.gaugeTitle}
                  maxLength={32}
                  onChange={(event) =>
                    setInterpretation({ ...interpretation, gaugeTitle: event.target.value })
                  }
                  className="h-11 text-base sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="lm35-gauge-unit"
                  className="text-xs font-medium text-text-secondary"
                >
                  واحد نمایش
                </Label>
                <Input
                  id="lm35-gauge-unit"
                  value={interpretation.gaugeUnit}
                  maxLength={10}
                  onChange={(event) =>
                    setInterpretation({ ...interpretation, gaugeUnit: event.target.value })
                  }
                  className="h-11 text-base sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="lm35-gauge-start"
                  className="text-xs font-medium text-text-secondary"
                >
                  زاویه شروع
                </Label>
                <Input
                  id="lm35-gauge-start"
                  type="number"
                  min={-360}
                  max={360}
                  dir="ltr"
                  value={interpretation.gaugeStartAngle}
                  onChange={(event) => {
                    const value = Number(event.target.value);

                    if (Number.isFinite(value)) {
                      setInterpretation({ ...interpretation, gaugeStartAngle: value });
                    }
                  }}
                  className="h-11 font-mono text-base tabular-nums sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lm35-gauge-end" className="text-xs font-medium text-text-secondary">
                  زاویه پایان
                </Label>
                <Input
                  id="lm35-gauge-end"
                  type="number"
                  min={-360}
                  max={360}
                  dir="ltr"
                  value={interpretation.gaugeEndAngle}
                  onChange={(event) => {
                    const value = Number(event.target.value);

                    if (Number.isFinite(value)) {
                      setInterpretation({ ...interpretation, gaugeEndAngle: value });
                    }
                  }}
                  className="h-11 font-mono text-base tabular-nums sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="lm35-gauge-ticks"
                  className="text-xs font-medium text-text-secondary"
                >
                  تعداد درجه‌بندی
                </Label>
                <Input
                  id="lm35-gauge-ticks"
                  type="number"
                  min={0}
                  max={120}
                  dir="ltr"
                  value={interpretation.gaugeTickCount}
                  onChange={(event) => {
                    const value = Number(event.target.value);

                    if (Number.isFinite(value)) {
                      setInterpretation({ ...interpretation, gaugeTickCount: value });
                    }
                  }}
                  className="h-11 font-mono text-base tabular-nums sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="lm35-gauge-decimals"
                  className="text-xs font-medium text-text-secondary"
                >
                  رقم اعشار
                </Label>
                <Input
                  id="lm35-gauge-decimals"
                  type="number"
                  min={0}
                  max={2}
                  dir="ltr"
                  value={interpretation.gaugeDecimals}
                  onChange={(event) => {
                    const value = Number(event.target.value);

                    if (Number.isFinite(value)) {
                      setInterpretation({ ...interpretation, gaugeDecimals: value });
                    }
                  }}
                  className="h-11 font-mono text-base tabular-nums sm:text-sm"
                />
              </div>
            </div>
          </div>
        )}

      {analogInputSource === "sensor" && interpretation.model === "ldr" && (
        <p className="rounded-lg border border-border-color bg-bg-primary px-3 py-2 text-xs leading-5 text-text-secondary">
          لوکس فقط پس از کالیبراسیون با لوکس‌متر نمایش داده می‌شود؛ پیش از آن واحد ADC است.
        </p>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-text-primary">تنظیمات ADC</span>
          <span className="font-mono text-xs tabular-nums text-text-secondary" dir="ltr">
            {adcResolution}-bit · 0..{maxValue}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 @container @min-[480px]:grid-cols-2">
          <div className="space-y-2">
            <Label
              htmlFor="adc-resolution-select"
              className="text-sm font-semibold text-text-primary"
            >
              دقت خواندن ADC (بیت)
            </Label>
            <Select
              id="adc-resolution-select"
              name="segment-adc-resolution"
              value={adcResolution}
              onChange={(event) => onResolutionChange(Number.parseInt(event.target.value, 10))}
              className="h-11 font-sans text-base sm:text-sm"
            >
              {[12, 11, 10, 9, 8].map((bits) => (
                <option key={bits} value={bits} className="bg-card-bg-solid">
                  {bits} بیت {bits === 12 ? "(پیش‌فرض)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="adc-interval-input" className="text-sm font-semibold text-text-primary">
              فاصله نمونه‌برداری (ms)
            </Label>
            <Input
              id="adc-interval-input"
              name="segment-adc-sample-interval"
              type="number"
              min={MIN_ADC_SAMPLE_INTERVAL_MS}
              max={MAX_ADC_SAMPLE_INTERVAL_MS}
              step={50}
              value={adcSampleIntervalMs}
              onChange={(event) => {
                const value = Number.parseInt(event.target.value, 10);

                if (Number.isFinite(value)) setAdcSampleIntervalMs(value);
              }}
              className="h-11 font-mono text-base tabular-nums sm:text-sm"
              dir="ltr"
            />
          </div>
          <div className="space-y-2 @min-[480px]:col-span-2">
            <Label htmlFor="adc-delta-input" className="text-sm font-semibold text-text-primary">
              {usesLm35 ? "حداقل تغییر دما برای ارسال (°C)" : "حداقل تغییر برای ارسال مقدار (ADC)"}
            </Label>
            <Input
              id="adc-delta-input"
              name="segment-adc-delta-threshold"
              type="number"
              min={usesLm35 ? 0.1 : MIN_ADC_DELTA_THRESHOLD}
              max={usesLm35 ? deltaDisplayMax : maxValue}
              step={usesLm35 ? 0.1 : 1}
              value={usesLm35 ? deltaDisplayValue.toFixed(1) : adcDeltaThreshold}
              onChange={(event) => {
                const value = usesLm35
                  ? Number.parseFloat(event.target.value)
                  : Number.parseInt(event.target.value, 10);

                if (!Number.isFinite(value)) return;
                setAdcDeltaThreshold(
                  usesLm35
                    ? analogInputDisplayDeltaToRawValue(value, interpretation, adcResolution)
                    : value,
                );
              }}
              className="h-11 font-mono text-base tabular-nums sm:text-sm"
              dir="ltr"
            />
          </div>
        </div>
        <p className="text-xs leading-5 text-text-secondary">
          {usesLm35
            ? `مقدار برحسب درجه وارد می‌شود؛ ضریب فعلی حدود ${Math.max(
                1,
                Math.round(
                  1 / analogInputRawDeltaToDisplayValue(1, interpretation, adcResolution),
                ),
              )} واحد ADC برای ESP32 است. کالیبراسیون، تبدیل را دقیق‌تر می‌کند.`
            : "تنظیمات نمونه‌برداری و حداقل تغییر، فقط نحوه خواندن و ارسال مقدار خام ADC را کنترل می‌کنند."}
        </p>
      </div>
    </section>
  );
}
