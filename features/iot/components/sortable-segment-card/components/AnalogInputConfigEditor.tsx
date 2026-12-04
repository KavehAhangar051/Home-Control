"use client";

import { useState } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useOptionalDashboard } from "@/features/dashboard/context/DashboardContext";
import {
  clampAdcDeltaThreshold,
  clampAdcResolution,
  clampAdcSampleInterval,
  getAdcMaxValue,
  getDefaultAnalogInputInterpretation,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
  rescaleAnalogInputInterpretation,
  MAX_ADC_RESOLUTION,
  MIN_ADC_RESOLUTION,
  MIN_ADC_SAMPLE_INTERVAL_MS,
  MAX_ADC_SAMPLE_INTERVAL_MS,
  MIN_ADC_DELTA_THRESHOLD,
} from "@/features/iot/utils/analogInput";
import type { SegmentData } from "../core/types";

interface AnalogInputConfigEditorProps {
  segment: SegmentData;
  onApplied?: () => void;
}

export default function AnalogInputConfigEditor({
  segment,
  onApplied,
}: AnalogInputConfigEditorProps) {
  const dashboard = useOptionalDashboard();
  const liveRawValue = useIoTStore((state) => state.pinsAnalogValue[segment.pin]);
  const initial = normalizeAnalogInputConfig({
    adcResolution: segment.adcResolution,
    adcSampleIntervalMs: segment.adcSampleIntervalMs,
    adcDeltaThreshold: segment.adcDeltaThreshold,
    adcHighThreshold: segment.adcHighThreshold,
    adcLowThreshold: segment.adcLowThreshold,
  });

  const [source, setSource] = useState<"sensor" | "resistor">(
    segment.analogInputSource === "resistor" ? "resistor" : "sensor",
  );
  const [resolution, setResolution] = useState(initial.adcResolution);
  const [sampleIntervalMs, setSampleIntervalMs] = useState(initial.adcSampleIntervalMs);
  const [deltaThreshold, setDeltaThreshold] = useState(initial.adcDeltaThreshold);
  const [interpretation, setInterpretation] = useState(() =>
    normalizeAnalogInputInterpretation(
      segment.analogInterpretation ?? getDefaultAnalogInputInterpretation(initial.adcResolution),
      segment.analogInputSource === "resistor" ? "resistor" : "sensor",
      initial.adcResolution,
    ),
  );

  const maxValue = getAdcMaxValue(resolution);

  const persistConfig = (
    nextSource: "sensor" | "resistor",
    nextInterpretation: typeof interpretation,
  ) => {
    if (!dashboard?.handleUpdateAnalogInputConfig) return false;

    const normalized = normalizeAnalogInputConfig({
      adcResolution: resolution,
      adcSampleIntervalMs: clampAdcSampleInterval(sampleIntervalMs),
      adcDeltaThreshold: clampAdcDeltaThreshold(deltaThreshold, resolution),
      adcHighThreshold: segment.adcHighThreshold,
      adcLowThreshold: segment.adcLowThreshold,
    });
    const normalizedInterpretation = normalizeAnalogInputInterpretation(
      nextInterpretation,
      nextSource,
      resolution,
    );

    return dashboard.handleUpdateAnalogInputConfig(segment.id, {
      source: nextSource,
      interpretation: normalizedInterpretation,
      ...normalized,
    });
  };

  const calibration = interpretation.lm35Calibration;
  const calibrationSpan = calibration.rawAt100C - calibration.rawAt0C;
  const isCalibrationValid =
    Number.isInteger(calibration.rawAt0C) &&
    Number.isInteger(calibration.rawAt100C) &&
    calibration.rawAt0C >= 0 &&
    calibration.rawAt0C <= maxValue &&
    calibration.rawAt100C >= 0 &&
    calibration.rawAt100C <= maxValue &&
    calibrationSpan > 0;

  const handleResolutionChange = (value: number) => {
    const nextResolution = clampAdcResolution(value);
    setInterpretation((current) =>
      rescaleAnalogInputInterpretation(current, source, resolution, nextResolution),
    );
    setResolution(nextResolution);
    setDeltaThreshold((current) => clampAdcDeltaThreshold(current, nextResolution));
  };

  const handleSourceChange = (nextSource: "sensor" | "resistor") => {
    const nextInterpretation =
      nextSource === "resistor" ? { ...interpretation, model: "raw" as const } : interpretation;

    setSource(nextSource);
    setInterpretation(nextInterpretation);
    persistConfig(nextSource, nextInterpretation);
  };

  const handleSave = () => {
    if (source === "sensor" && interpretation.model === "lm35" && !isCalibrationValid) return;

    persistConfig(source, interpretation);
    onApplied?.();
  };

  return (
    <div className="flex flex-col gap-3 text-right" dir="rtl">
      <div className="space-y-1.5">
        <label htmlFor={`analog-source-${segment.id}`} className="text-[11px] font-semibold text-text-secondary">
          چه چیزی به این ورودی متصل است؟
        </label>
        <select
          id={`analog-source-${segment.id}`}
          value={source}
          onChange={(event) => handleSourceChange(event.target.value as "sensor" | "resistor")}
          className="h-8 w-full rounded-lg border border-border-color bg-secondary px-2 text-xs text-text-primary outline-none focus:border-accent3"
        >
          <option value="sensor">سنسور آنالوگ</option>
          <option value="resistor">مقاومت معمولی</option>
        </select>
      </div>

      {source === "sensor" && (
        <div className="space-y-1.5">
          <label htmlFor={`analog-model-${segment.id}`} className="text-[11px] font-semibold text-text-secondary">
            مدل سنسور
          </label>
          <select
            id={`analog-model-${segment.id}`}
            value={interpretation.model}
            onChange={(event) => {
              const nextInterpretation = {
                ...interpretation,
                model: event.target.value === "lm35" ? "lm35" as const : "raw" as const,
              };
              setInterpretation(nextInterpretation);
              persistConfig(source, nextInterpretation);
            }}
            className="h-8 w-full rounded-lg border border-border-color bg-secondary px-2 text-xs text-text-primary outline-none focus:border-accent3"
          >
            <option value="raw">سنسور عمومی (مقدار خام ADC)</option>
            <option value="lm35">LM35 — دما</option>
          </select>
        </div>
      )}

      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold text-text-secondary">نحوه نمایش مقدار</span>
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-border-color bg-secondary p-1">
          <button
            type="button"
            aria-pressed={interpretation.displayMode === "text"}
            onClick={() => {
              const nextInterpretation = { ...interpretation, displayMode: "text" as const };
              setInterpretation(nextInterpretation);
              persistConfig(source, nextInterpretation);
            }}
            className={`h-7 rounded-md text-[11px] font-semibold transition-colors ${interpretation.displayMode === "text" ? "bg-accent3 text-accent3-foreground" : "text-text-secondary"}`}
          >
            متنی
          </button>
          <button
            type="button"
            aria-pressed={interpretation.displayMode === "gauge"}
            onClick={() => {
              const nextInterpretation = { ...interpretation, displayMode: "gauge" as const };
              setInterpretation(nextInterpretation);
              persistConfig(source, nextInterpretation);
            }}
            className={`h-7 rounded-md text-[11px] font-semibold transition-colors ${interpretation.displayMode === "gauge" ? "bg-accent3 text-accent3-foreground" : "text-text-secondary"}`}
          >
            Gauge
          </button>
        </div>
      </div>

      {source === "sensor" && interpretation.model === "lm35" && (
        <div className="space-y-2 rounded-xl border border-border-color bg-bg-primary p-2.5">
          <div className="text-[11px] font-semibold text-text-primary">کالیبراسیون LM35</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between gap-1 text-[10px] text-text-muted">
                <span>مقدار ADC در ۰°C</span>
                <button
                  type="button"
                  disabled={liveRawValue === undefined}
                  onClick={() =>
                    setInterpretation((current) => ({
                      ...current,
                      lm35Calibration: {
                        ...current.lm35Calibration,
                        rawAt0C: Math.min(maxValue, Math.max(0, Math.round(liveRawValue ?? 0))),
                      },
                    }))
                  }
                  className="font-semibold text-accent3 disabled:opacity-40"
                >
                  ثبت مقدار فعلی
                </button>
              </span>
              <input
                type="number"
                dir="ltr"
                min={0}
                max={maxValue}
                step={1}
                value={interpretation.lm35Calibration.rawAt0C}
                onChange={(event) => {
                  const value = Number.parseInt(event.target.value, 10);
                  if (Number.isFinite(value)) {
                    setInterpretation((current) => ({
                      ...current,
                      lm35Calibration: { ...current.lm35Calibration, rawAt0C: value },
                    }));
                  }
                }}
                className="h-8 w-full rounded-lg border border-border-color bg-secondary px-2 font-mono text-xs text-text-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between gap-1 text-[10px] text-text-muted">
                <span>مقدار ADC در ۱۰۰°C</span>
                <button
                  type="button"
                  disabled={liveRawValue === undefined}
                  onClick={() =>
                    setInterpretation((current) => ({
                      ...current,
                      lm35Calibration: {
                        ...current.lm35Calibration,
                        rawAt100C: Math.min(maxValue, Math.max(0, Math.round(liveRawValue ?? 0))),
                      },
                    }))
                  }
                  className="font-semibold text-accent3 disabled:opacity-40"
                >
                  ثبت مقدار فعلی
                </button>
              </span>
              <input
                type="number"
                dir="ltr"
                min={1}
                max={maxValue}
                step={1}
                value={interpretation.lm35Calibration.rawAt100C}
                onChange={(event) => {
                  const value = Number.parseInt(event.target.value, 10);
                  if (Number.isFinite(value)) {
                    setInterpretation((current) => ({
                      ...current,
                      lm35Calibration: { ...current.lm35Calibration, rawAt100C: value },
                    }));
                  }
                }}
                className="h-8 w-full rounded-lg border border-border-color bg-secondary px-2 font-mono text-xs text-text-primary"
              />
            </label>
          </div>
          <p className="text-[10px] leading-4 text-text-muted">
            کالیبراسیون دو نقطه‌ایِ کل مسیر اندازه‌گیری: سنسور را در دمای مرجع ۰°C قرار دهید، پس از پایدار شدن مقدار، «ثبت مقدار فعلی» را بزنید؛ همین کار را در دمای مرجع ۱۰۰°C تکرار کنید. داشبورد خطای سنسور، ADC و برد را در یک تبدیل خطی جبران می‌کند.
          </p>
          <p className="text-[10px] leading-4 text-text-muted">
            مقدارهای اولیه تخمینی‌اند و برای دقت واقعی باید با اندازه‌گیری روی همین برد جایگزین شوند.
          </p>
          <p className="text-[10px] font-mono tabular-nums text-text-primary" dir="ltr">
            {calibrationSpan > 0 ? `${(calibrationSpan / 100).toFixed(2)} ADC / °C` : "بازه کالیبراسیون نامعتبر"}
          </p>
          {!isCalibrationValid && (
            <p role="alert" className="text-[10px] leading-4 text-warning">
              مقدار ADC در ۱۰۰°C باید از مقدار ADC در ۰°C بیشتر باشد و هر دو در محدوده رزولوشن فعلی قرار بگیرند.
            </p>
          )}
          <p className="text-[10px] leading-4 text-warning">
            در اتصال تک‌منبع، بازه قابل نمایش ۰ تا ۱۵۰ درجه است؛ اندازه‌گیری دمای منفی به مدار تغذیه مناسب نیاز دارد.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 rounded-xl border border-border-color bg-secondary px-2.5 py-1.5">
        <span className="text-[11px] text-text-secondary">دقت ADC</span>
        <div className="flex items-center gap-1" dir="ltr">
          {([8, 9, 10, 11, 12] as const).map((bits) => (
            <button
              key={bits}
              type="button"
              onClick={() => handleResolutionChange(bits)}
              aria-pressed={resolution === bits}
              className={`h-6 min-w-7 rounded-md px-1.5 font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                resolution === bits
                  ? "bg-accent3 text-accent3-foreground"
                  : "bg-card-bg-solid text-text-muted hover:text-text-primary"
              }`}
            >
              {bits}b
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-text-muted">فاصله نمونه‌برداری (ms)</span>
          <input
            type="number"
            dir="ltr"
            min={MIN_ADC_SAMPLE_INTERVAL_MS}
            max={MAX_ADC_SAMPLE_INTERVAL_MS}
            value={sampleIntervalMs}
            onChange={(event) => setSampleIntervalMs(Number(event.target.value))}
            onBlur={() => setSampleIntervalMs((value) => clampAdcSampleInterval(value))}
            className="h-8 w-full rounded-lg border border-border-color bg-secondary px-2 font-mono text-xs tabular-nums text-text-primary"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-text-muted">حداقل تغییر (Delta)</span>
          <input
            type="number"
            dir="ltr"
            min={MIN_ADC_DELTA_THRESHOLD}
            max={maxValue}
            value={deltaThreshold}
            onChange={(event) => setDeltaThreshold(Number(event.target.value))}
            onBlur={() => setDeltaThreshold((value) => clampAdcDeltaThreshold(value, resolution))}
            className="h-8 w-full rounded-lg border border-border-color bg-secondary px-2 font-mono text-xs tabular-nums text-text-primary"
          />
        </label>
      </div>

      <p className="text-[10px] leading-4 text-text-muted">
        نوع سنسور، کالیبراسیون و نحوه نمایش فقط در داشبورد ذخیره می‌شوند؛ تنظیمات ADC روی ESP32 اعمال می‌شوند.
      </p>

      <button
        type="button"
        disabled={
          resolution < MIN_ADC_RESOLUTION ||
          resolution > MAX_ADC_RESOLUTION ||
          (source === "sensor" && interpretation.model === "lm35" && !isCalibrationValid)
        }
        onClick={handleSave}
        className="h-8 w-full rounded-xl bg-accent3 px-3 text-xs font-semibold text-accent3-foreground transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
      >
        ذخیره تنظیمات
      </button>
    </div>
  );
}
