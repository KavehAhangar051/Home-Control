"use client";

import { ChevronDown, X } from "@/components/ui/dashboard-direct-icons";
import { useEffect, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useOptionalDashboard } from "@/features/dashboard";
import Lm35GaugeSettings from "@/features/iot/components/analog-display/Lm35GaugeSettings";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  analogInputDisplayDeltaToRawValue,
  analogInputRawDeltaToDisplayValue,
  analogInputRawToDisplayValue,
  clampAdcDeltaThreshold,
  clampAdcResolution,
  clampAdcSampleInterval,
  computeSmartGaugeTickCount,
  DEFAULT_LM35_DELTA_C,
  DEFAULT_LM35_SAMPLE_INTERVAL_MS,
  fitLm35Calibration,
  getAdcMaxValue,
  getDefaultAnalogInputInterpretation,
  getLm35CalibrationResiduals,
  MAX_ADC_RESOLUTION,
  MAX_ADC_SAMPLE_INTERVAL_MS,
  MIN_ADC_DELTA_THRESHOLD,
  MIN_ADC_RESOLUTION,
  MIN_ADC_SAMPLE_INTERVAL_MS,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
  normalizeLm35Unit,
  rescaleAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import LdrCalibrationEditor from "./LdrCalibrationEditor";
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
    ...(segment.adcResolution !== undefined ? { adcResolution: segment.adcResolution } : {}),
    ...(segment.adcSampleIntervalMs !== undefined
      ? { adcSampleIntervalMs: segment.adcSampleIntervalMs }
      : {}),
    ...(segment.adcDeltaThreshold !== undefined
      ? { adcDeltaThreshold: segment.adcDeltaThreshold }
      : {}),
    ...(segment.adcHighThreshold !== undefined
      ? { adcHighThreshold: segment.adcHighThreshold }
      : {}),
    ...(segment.adcLowThreshold !== undefined ? { adcLowThreshold: segment.adcLowThreshold } : {}),
  });

  const [source, setSource] = useState<"sensor" | "resistor">(
    segment.analogInputSource === "resistor" ? "resistor" : "sensor",
  );

  const [resolution, setResolution] = useState(initial.adcResolution);
  const [sampleIntervalMs, setSampleIntervalMs] = useState(initial.adcSampleIntervalMs);
  const [deltaThreshold, setDeltaThreshold] = useState(initial.adcDeltaThreshold);
  const [referenceTemperature, setReferenceTemperature] = useState("");
  const [showTextCalibrationMore, setShowTextCalibrationMore] = useState(false);
  const reduceMotion = useDashboardReducedMotion();

  const [interpretation, setInterpretation] = useState(() =>
    normalizeAnalogInputInterpretation(
      segment.analogInterpretation ?? getDefaultAnalogInputInterpretation(initial.adcResolution),
      segment.analogInputSource === "resistor" ? "resistor" : "sensor",
      initial.adcResolution,
    ),
  );

  const maxValue = getAdcMaxValue(resolution);
  const usesLm35 = source === "sensor" && interpretation.model === "lm35";
  const lm35Unit = normalizeLm35Unit(interpretation.gaugeUnit);
  const deltaMultiplier = lm35Unit === "°F" ? 1.8 : 1;

  const deltaDisplayValue = usesLm35
    ? analogInputRawDeltaToDisplayValue(deltaThreshold, interpretation, resolution) *
      deltaMultiplier
    : deltaThreshold;

  const [deltaDraft, setDeltaDraft] = useState<string>(() =>
    usesLm35 ? deltaDisplayValue.toFixed(1) : String(deltaThreshold),
  );
  const [isEditingDelta, setIsEditingDelta] = useState(false);

  useEffect(() => {
    if (!isEditingDelta) {
      setDeltaDraft(usesLm35 ? deltaDisplayValue.toFixed(1) : String(deltaThreshold));
    }
  }, [deltaDisplayValue, deltaThreshold, isEditingDelta, usesLm35]);

  const persistConfig = (
    nextSource: "sensor" | "resistor",
    nextInterpretation: typeof interpretation,
    nextDeltaThreshold = deltaThreshold,
    nextSampleIntervalMs = sampleIntervalMs,
  ) => {
    if (!dashboard?.handleUpdateAnalogInputConfig) return false;

    const normalized = normalizeAnalogInputConfig({
      adcResolution: resolution,
      adcSampleIntervalMs: clampAdcSampleInterval(nextSampleIntervalMs),
      adcDeltaThreshold: clampAdcDeltaThreshold(nextDeltaThreshold, resolution),
      ...(segment.adcHighThreshold !== undefined
        ? { adcHighThreshold: segment.adcHighThreshold }
        : {}),
      ...(segment.adcLowThreshold !== undefined ? { adcLowThreshold: segment.adcLowThreshold } : {}),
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
  const calibrationPreview = fitLm35Calibration(calibration.points, resolution);

  const calibrationResiduals = calibrationPreview
    ? getLm35CalibrationResiduals(calibration.points, calibrationPreview)
    : [];

  const liveTemperatureBefore =
    liveRawValue === undefined
      ? null
      : analogInputRawToDisplayValue(liveRawValue, interpretation, resolution);

  const liveTemperatureAfter =
    liveRawValue === undefined || !calibrationPreview
      ? null
      : Math.min(
          150,
          Math.max(0, calibrationPreview.slope * liveRawValue + calibrationPreview.offset),
        );

  const updateCalibration = (nextCalibration: typeof calibration) => {
    const temperatureDelta = analogInputRawDeltaToDisplayValue(
      deltaThreshold,
      interpretation,
      resolution,
    );

    const nextInterpretation = { ...interpretation, lm35Calibration: nextCalibration };

    const nextDeltaThreshold = analogInputDisplayDeltaToRawValue(
      temperatureDelta,
      nextInterpretation,
      resolution,
    );

    setInterpretation(nextInterpretation);
    setDeltaThreshold(nextDeltaThreshold);
    persistConfig(source, nextInterpretation, nextDeltaThreshold);
  };

  const handleAddCalibrationPoint = () => {
    const temperatureC = Number(referenceTemperature);

    if (
      liveRawValue === undefined ||
      !Number.isFinite(temperatureC) ||
      temperatureC < 0 ||
      temperatureC > 150 ||
      calibration.points.length >= 32
    )
      return;

    updateCalibration({
      ...calibration,
      points: [
        ...calibration.points,
        {
          id: crypto.randomUUID(),
          temperatureC,
          rawAdc: Math.min(maxValue, Math.max(0, Math.round(liveRawValue))),
        },
      ],
    });
    setReferenceTemperature("");
  };

  const handleApplyCalibration = () => {
    if (!calibrationPreview) return;
    updateCalibration({ ...calibration, applied: calibrationPreview });
    onApplied?.();
  };

  const handleResetCalibration = () => {
    const defaults = getDefaultAnalogInputInterpretation(resolution);
    updateCalibration({ ...defaults.lm35Calibration, points: [], applied: null });
  };

  const handleResolutionChange = (value: number) => {
    const nextResolution = clampAdcResolution(value);

    const temperatureDelta =
      source === "sensor" && interpretation.model === "lm35"
        ? analogInputRawDeltaToDisplayValue(deltaThreshold, interpretation, resolution)
        : null;

    const nextInterpretation = rescaleAnalogInputInterpretation(
      interpretation,
      source,
      resolution,
      nextResolution,
    );

    const nextDeltaThreshold =
      temperatureDelta === null
        ? clampAdcDeltaThreshold(deltaThreshold, nextResolution)
        : analogInputDisplayDeltaToRawValue(temperatureDelta, nextInterpretation, nextResolution);

    setInterpretation(nextInterpretation);
    setResolution(nextResolution);
    setDeltaThreshold(nextDeltaThreshold);
  };

  const handleLdrCalibrationChange = (
    nextCalibration: NonNullable<typeof interpretation.ldrCalibration>,
  ) => {
    setInterpretation((current) => ({ ...current, ldrCalibration: nextCalibration }));
  };

  const handleLdrCalibrationCommit = (
    nextCalibration: NonNullable<typeof interpretation.ldrCalibration>,
  ) => {
    persistConfig(source, { ...interpretation, ldrCalibration: nextCalibration });
  };

  const handleSourceChange = (nextSource: "sensor" | "resistor") => {
    const nextInterpretation =
      nextSource === "resistor" ? { ...interpretation, model: "raw" as const } : interpretation;

    setSource(nextSource);
    setInterpretation(nextInterpretation);
    persistConfig(nextSource, nextInterpretation);
  };

  const handleSave = () => {
    persistConfig(source, interpretation);
    onApplied?.();
  };

  return (
    <div className="flex flex-col gap-3 text-start" dir="rtl">
      <div className="space-y-1.5">
        <Label
          htmlFor={`analog-source-${segment.id}`}
          className="text-xs font-semibold text-text-secondary"
        >
          چه چیزی به این ورودی متصل است؟
        </Label>
        <Select
          id={`analog-source-${segment.id}`}
          value={source}
          onChange={(event) => {
            const nextSource = event.target.value;

            if (nextSource !== "sensor" && nextSource !== "resistor") return;
            handleSourceChange(nextSource);
          }}
          className="h-10 sm:h-9 w-full font-sans text-base sm:text-xs"
        >
          <option value="sensor" className="bg-card-bg-solid">
            سنسور آنالوگ
          </option>
          <option value="resistor" className="bg-card-bg-solid">
            مقاومت معمولی
          </option>
        </Select>
      </div>

      {source === "sensor" && (
        <div className="space-y-1.5">
          <Label
            htmlFor={`analog-model-${segment.id}`}
            className="text-xs font-semibold text-text-secondary"
          >
            مدل سنسور
          </Label>
          <Select
            id={`analog-model-${segment.id}`}
            value={interpretation.model}
            onChange={(event) => {
              const nextModel =
                event.target.value === "lm35"
                  ? ("lm35" as const)
                  : event.target.value === "ldr"
                    ? ("ldr" as const)
                    : ("raw" as const);

              if (nextModel === "lm35") {
                const nextUnit = normalizeLm35Unit(interpretation.gaugeUnit);

                const nextInterpretation = {
                  ...interpretation,
                  model: "lm35" as const,
                  displayMode: "gauge" as const,
                  gaugeUnit: nextUnit,
                  gaugeTickCount: computeSmartGaugeTickCount(
                    interpretation.gaugeRange.min,
                    interpretation.gaugeRange.max,
                    nextUnit,
                  ),
                };

                const nextDelta = analogInputDisplayDeltaToRawValue(
                  DEFAULT_LM35_DELTA_C,
                  nextInterpretation,
                  resolution,
                );

                setInterpretation(nextInterpretation);
                setSampleIntervalMs(DEFAULT_LM35_SAMPLE_INTERVAL_MS);
                setDeltaThreshold(nextDelta);
                persistConfig(
                  source,
                  nextInterpretation,
                  nextDelta,
                  DEFAULT_LM35_SAMPLE_INTERVAL_MS,
                );

                return;
              }

              const nextInterpretation = { ...interpretation, model: nextModel };

              setInterpretation(nextInterpretation);
              persistConfig(source, nextInterpretation);
            }}
            className="h-10 sm:h-9 w-full font-sans text-base sm:text-xs"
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

      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-text-secondary">نحوه نمایش مقدار</span>
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-border-color bg-secondary p-1">
          <button
            type="button"
            aria-pressed={interpretation.displayMode === "text"}
            onClick={() => {
              const nextInterpretation = { ...interpretation, displayMode: "text" as const };
              setInterpretation(nextInterpretation);
              persistConfig(source, nextInterpretation);
            }}
            className={`min-h-9 sm:min-h-8 cursor-pointer rounded-md text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${interpretation.displayMode === "text" ? "bg-accent3 text-accent3-foreground" : "text-text-secondary hover:text-text-primary"}`}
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
            className={`min-h-9 sm:min-h-8 cursor-pointer rounded-md text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${interpretation.displayMode === "gauge" ? "bg-accent3 text-accent3-foreground" : "text-text-secondary hover:text-text-primary"}`}
          >
            Gauge
          </button>
        </div>
      </div>

      {(() => {
        const lm35CalibrationBlock = (
          <div className="space-y-2.5 rounded-xl border border-border-color bg-bg-primary p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-text-primary">
                کالیبراسیون چندنقطه‌ای LM35
              </div>
              <span className="font-mono text-xs tabular-nums text-text-secondary">
                {calibration.points.length}/32 نقطه
              </span>
            </div>

            <p className="text-xs leading-5 text-text-secondary">
              دمای واقعی را با دماسنج مرجع اندازه بگیر. پس از پایدار شدن دما، مقدار ADC فعلی را
              همراه دمای مرجع ثبت کن. برای نتیجه بهتر، نقاط را در دماهای متفاوت و در محدوده کاری
              موردنیاز ثبت کن.
            </p>

            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor={`lm35-ref-temp-${segment.id}`}
                  className="text-xs text-text-secondary"
                >
                  دمای مرجع (°C)
                </Label>
                <Input
                  id={`lm35-ref-temp-${segment.id}`}
                  type="number"
                  dir="ltr"
                  min={0}
                  max={150}
                  step="0.1"
                  value={referenceTemperature}
                  onChange={(event) => setReferenceTemperature(event.target.value)}
                  placeholder="مثلاً 24.5"
                  className="h-10 sm:h-8 w-full bg-secondary font-mono tabular-nums text-base sm:text-xs"
                />
              </div>
              <button
                type="button"
                disabled={
                  liveRawValue === undefined ||
                  !referenceTemperature.trim() ||
                  !Number.isFinite(Number(referenceTemperature)) ||
                  Number(referenceTemperature) < 0 ||
                  Number(referenceTemperature) > 150 ||
                  calibration.points.length >= 32
                }
                onClick={handleAddCalibrationPoint}
                className="h-10 sm:h-8 cursor-pointer rounded-lg bg-accent3 px-3 text-xs font-semibold text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ثبت ADC فعلی
              </button>
            </div>

            <div className="rounded-lg border border-border-color">
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2 border-b border-border-color px-2 py-1.5 text-xs font-semibold text-text-secondary">
                <span>دمای مرجع °C</span>
                <span>مقدار ADC</span>
                <span>حذف</span>
              </div>
              {calibration.points.length === 0 ? (
                <p className="px-2 py-3 text-center text-xs text-text-secondary">
                  هنوز نقطه‌ای ثبت نشده است.
                </p>
              ) : (
                <div className="max-h-36 space-y-1 overflow-y-auto overscroll-contain p-1.5">
                  {calibration.points.map((point, index) => (
                    <div
                      key={point.id}
                      className="grid grid-cols-[1fr_1fr_auto] items-center gap-2"
                    >
                      <Input
                        aria-label={`دمای مرجع نقطه ${index + 1}`}
                        type="number"
                        dir="ltr"
                        min={0}
                        max={150}
                        step="0.1"
                        value={point.temperatureC}
                        onChange={(event) => {
                          const value = Number(event.target.value);

                          if (!Number.isFinite(value) || value < 0 || value > 150) return;

                          const points = calibration.points.map((item, pointIndex) =>
                            pointIndex === index ? { ...item, temperatureC: value } : item,
                          );

                          setInterpretation({
                            ...interpretation,
                            lm35Calibration: { ...calibration, points },
                          });
                        }}
                        onBlur={() => persistConfig(source, interpretation)}
                        className="h-9 sm:h-7 min-w-0 bg-secondary px-1.5 font-mono tabular-nums text-base sm:text-xs"
                      />
                      <Input
                        aria-label={`مقدار ADC نقطه ${index + 1}`}
                        type="number"
                        dir="ltr"
                        min={0}
                        max={maxValue}
                        step={1}
                        value={point.rawAdc}
                        onChange={(event) => {
                          const value = Number(event.target.value);

                          if (!Number.isInteger(value) || value < 0 || value > maxValue) return;

                          const points = calibration.points.map((item, pointIndex) =>
                            pointIndex === index ? { ...item, rawAdc: value } : item,
                          );

                          setInterpretation({
                            ...interpretation,
                            lm35Calibration: { ...calibration, points },
                          });
                        }}
                        onBlur={() => persistConfig(source, interpretation)}
                        className="h-9 sm:h-7 min-w-0 bg-secondary px-1.5 font-mono tabular-nums text-base sm:text-xs"
                      />
                      <button
                        type="button"
                        aria-label={`حذف نقطه ${index + 1}`}
                        onClick={() =>
                          updateCalibration({
                            ...calibration,
                            points: calibration.points.filter(
                              (_, pointIndex) => pointIndex !== index,
                            ),
                          })
                        }
                        className="flex size-9 sm:size-7 cursor-pointer items-center justify-center rounded-md text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                      {calibrationResiduals[index] && (
                        <span
                          className={`col-span-2 font-mono text-xs tabular-nums ${calibrationResiduals[index].isOutlier ? "text-warning" : "text-text-secondary"}`}
                          dir="ltr"
                        >
                          خطا: {calibrationResiduals[index].errorC > 0 ? "+" : ""}
                          {calibrationResiduals[index].errorC.toFixed(2)} °C
                          {calibrationResiduals[index].isOutlier ? " · احتمال نقطه پرت" : ""}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {calibrationPreview ? (
              <div className="space-y-1.5 rounded-lg bg-secondary p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-primary">
                    پیش‌نمایش مدل رگرسیون خطی
                  </span>
                  <span className="font-mono text-xs tabular-nums text-text-secondary">
                    {calibrationPreview.pointCount} نقطه
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-xs text-text-secondary">دمای فعلی با مدل فعال</div>
                    <div
                      className="font-mono text-xs font-semibold tabular-nums text-text-primary"
                      dir="ltr"
                    >
                      {liveTemperatureBefore === null
                        ? "—"
                        : `${liveTemperatureBefore.toFixed(1)} °C`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-text-secondary">دمای فعلی با مدل پیشنهادی</div>
                    <div
                      className="font-mono text-xs font-semibold tabular-nums text-text-primary"
                      dir="ltr"
                    >
                      {liveTemperatureAfter === null
                        ? "—"
                        : `${liveTemperatureAfter.toFixed(1)} °C`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-text-secondary">میانگین خطا (RMSE)</div>
                    <div
                      className="font-mono text-xs font-semibold tabular-nums text-text-primary"
                      dir="ltr"
                    >
                      {calibrationPreview.rmse.toFixed(2)} °C
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-text-secondary">ضریب تعیین (R²)</div>
                    <div
                      className="font-mono text-xs font-semibold tabular-nums text-text-primary"
                      dir="ltr"
                    >
                      {(calibrationPreview.rSquared * 100).toFixed(1)}%
                    </div>
                  </div>
                </div>
                <div className="font-mono text-xs tabular-nums text-text-secondary" dir="ltr">
                  T = {calibrationPreview.slope.toFixed(5)} × ADC{" "}
                  {calibrationPreview.offset < 0 ? "−" : "+"}{" "}
                  {Math.abs(calibrationPreview.offset).toFixed(3)}
                </div>
                <div className="text-xs text-text-secondary">
                  {calibration.applied
                    ? "مدل فعال فعلی حفظ شده است؛ پیش‌نمایش هنوز اعمال نشده."
                    : "مدل کارخانه‌ای/پیش‌فرض همچنان فعال است."}
                </div>
                {calibrationResiduals.some((item) => item.isOutlier) && (
                  <p className="text-xs leading-5 text-warning">
                    چند نقطه با مدل اختلاف زیادی دارند؛ دمای مرجع و پایداری اندازه‌گیری آن‌ها را بررسی
                    کن.
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleApplyCalibration}
                  className="min-h-10 sm:min-h-8 w-full cursor-pointer rounded-lg bg-accent3 px-3 text-xs font-semibold text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  اعمال مدل پیشنهادی
                </button>
              </div>
            ) : (
              <p className="rounded-lg bg-secondary p-2.5 text-xs leading-5 text-text-secondary">
                برای محاسبه مدل، حداقل دو نقطه با مقدارهای ADC متفاوت ثبت کن.
              </p>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-text-secondary">
                {calibration.applied
                  ? `مدل کالیبره‌شده با ${calibration.applied.pointCount} نقطه فعال است.`
                  : "مدل کالیبره‌شده‌ای اعمال نشده است."}
              </span>
              <button
                type="button"
                onClick={handleResetCalibration}
                className="shrink-0 cursor-pointer rounded px-1.5 py-1 text-xs font-semibold text-warning hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                بازنشانی استاندارد
              </button>
            </div>
            <p className="text-xs leading-5 text-text-secondary">
              دمای مرجع باید با دماسنج معتبر و در کنار سنسور اندازه‌گیری شود. ثبت چند دما در یک بازه
              محدود، دقت مدل را فقط در همان محدوده بهبود می‌دهد.
            </p>
          </div>
        );

        if (!usesLm35) return null;

        if (interpretation.displayMode === "gauge") {
          return (
            <Lm35GaugeSettings
              interpretation={interpretation}
              adcResolution={resolution}
              onChange={setInterpretation}
              moreOptionsContent={lm35CalibrationBlock}
              moreOptionsSummary={`کمان، اعشار، کالیبراسیون (${calibration.points.length})`}
            />
          );
        }

        return (
          <div>
            <button
              type="button"
              onClick={() => setShowTextCalibrationMore((prev) => !prev)}
              aria-expanded={showTextCalibrationMore}
              aria-controls={`lm35-more-${segment.id}`}
              className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border-color bg-secondary/50 px-3 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent3/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <span>موارد بیشتر</span>
              <span className="flex items-center gap-2">
                <span className="text-micro font-normal text-text-secondary">
                  کالیبراسیون LM35 ({calibration.points.length})
                </span>
                <ChevronDown
                  className={`size-4 text-text-secondary transition-transform duration-200 motion-reduce:transition-none ${
                    showTextCalibrationMore ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>
            <AutoHeight id={`lm35-more-${segment.id}`} className="py-0.5">
              {showTextCalibrationMore && (
                <Effect
                  key="lm35-text-calibration"
                  fade
                  slide={{ direction: "down", offset: 6 }}
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
                >
                  <div className="pt-2.5">{lm35CalibrationBlock}</div>
                </Effect>
              )}
            </AutoHeight>
          </div>
        );
      })()}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border-color bg-secondary px-2.5 py-1.5">
        <span className="text-xs font-medium text-text-secondary">دقت ADC</span>
        <div className="flex items-center gap-1" dir="ltr">
          {([8, 9, 10, 11, 12] as const).map((bits) => (
            <button
              key={bits}
              type="button"
              onClick={() => handleResolutionChange(bits)}
              aria-pressed={resolution === bits}
              className={`min-h-8 sm:min-h-7 min-w-8 sm:min-w-7 rounded-md px-1.5 font-mono text-xs tabular-nums font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                resolution === bits
                  ? "bg-accent3 text-accent3-foreground"
                  : "bg-card-bg-solid text-text-secondary hover:text-text-primary"
              }`}
            >
              {bits}b
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <Label
            htmlFor={`analog-sample-interval-${segment.id}`}
            className="text-xs text-text-secondary"
          >
            فاصله نمونه‌برداری (ms)
          </Label>
          <Input
            id={`analog-sample-interval-${segment.id}`}
            type="number"
            dir="ltr"
            min={MIN_ADC_SAMPLE_INTERVAL_MS}
            max={MAX_ADC_SAMPLE_INTERVAL_MS}
            value={sampleIntervalMs}
            onChange={(event) => setSampleIntervalMs(Number(event.target.value))}
            onBlur={() => setSampleIntervalMs((value) => clampAdcSampleInterval(value))}
            className="h-10 sm:h-8 w-full bg-secondary font-mono tabular-nums text-base sm:text-xs"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label
            htmlFor={`analog-delta-threshold-${segment.id}`}
            className="text-xs text-text-secondary"
          >
            {usesLm35 ? `حداقل تغییر دما (${lm35Unit})` : "حداقل تغییر (ADC)"}
          </Label>
          <Input
            id={`analog-delta-threshold-${segment.id}`}
            type="number"
            dir="ltr"
            min={usesLm35 ? 0.1 : MIN_ADC_DELTA_THRESHOLD}
            max={
              usesLm35
                ? Math.min(
                    lm35Unit === "°F" ? 270 : 150,
                    analogInputRawDeltaToDisplayValue(maxValue, interpretation, resolution) *
                      deltaMultiplier,
                  )
                : maxValue
            }
            step={usesLm35 ? 0.1 : 1}
            value={deltaDraft}
            onFocus={() => setIsEditingDelta(true)}
            onChange={(event) => {
              const rawText = event.target.value;
              setDeltaDraft(rawText);

              const value = Number(rawText);

              if (!Number.isFinite(value)) return;
              setDeltaThreshold(
                usesLm35
                  ? analogInputDisplayDeltaToRawValue(
                      value / deltaMultiplier,
                      interpretation,
                      resolution,
                    )
                  : value,
              );
            }}
            onBlur={() => {
              setIsEditingDelta(false);
              setDeltaThreshold((value) => clampAdcDeltaThreshold(value, resolution));
              setDeltaDraft(usesLm35 ? deltaDisplayValue.toFixed(1) : String(deltaThreshold));
            }}
            className="h-10 sm:h-8 w-full bg-secondary font-mono tabular-nums text-base sm:text-xs"
          />
        </div>
      </div>

      {source === "sensor" && interpretation.model === "ldr" && (
        <LdrCalibrationEditor
          calibration={interpretation.ldrCalibration ?? { points: [], applied: null }}
          {...(liveRawValue !== undefined ? { liveRawValue } : {})}
          resolution={resolution}
          onChange={handleLdrCalibrationChange}
          onCommit={handleLdrCalibrationCommit}
        />
      )}

      <p className="text-xs leading-5 text-text-secondary">
        نوع سنسور، کالیبراسیون و نحوه نمایش فقط در داشبورد ذخیره می‌شوند؛ تنظیمات ADC روی ESP32 اعمال
        می‌شوند. تا پیش از اعمال کالیبراسیون LDR، مقدار آن با واحد ADC باقی می‌ماند.
      </p>

      <button
        type="button"
        disabled={resolution < MIN_ADC_RESOLUTION || resolution > MAX_ADC_RESOLUTION}
        onClick={handleSave}
        className="min-h-11 sm:min-h-9 w-full rounded-xl bg-accent3 px-3 text-xs font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
      >
        ذخیره تنظیمات
      </button>
    </div>
  );
}
