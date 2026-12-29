/**
 * @file features/iot/components/analytics/sensorKind/sensorKindProfile.ts
 * @description Resolves a segment's full analytics profile (units, range,
 * thresholds, gauge options and rule bands) from its saved configuration.
 */

import type { Segment } from "@/features/iot/hooks/store/types";
import {
  analogInputRawToDisplayValue,
  celsiusToGaugeUnit,
  clampAdcResolution,
  clampAdcSampleInterval,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  normalizeAdcThresholds,
  normalizeAnalogInputInterpretation,
  normalizeLm35Unit,
} from "@/features/iot/utils/analogInput";
import { isJsonNumber } from "@/lib/json";
import type { SensorKind, SensorProfile, SensorZoneRange } from "./sensorKindTypes";

/** Converts a raw ADC threshold/bound into the segment's display unit. */
function convertBoundToProfileValue(
  rawAdc: number,
  source: "sensor" | "resistor",
  interpretation: ReturnType<typeof normalizeAnalogInputInterpretation>,
  resolution: number,
  maxAdc: number,
): number {
  // Resistors stay on the raw ADC scale, exactly like the hardware range rules
  // that decide them, so a threshold means the same thing in firmware and here.
  if (source === "resistor") return Math.min(maxAdc, Math.max(0, rawAdc));

  const value = analogInputRawToDisplayValue(rawAdc, interpretation, resolution);

  return interpretation.model === "lm35"
    ? celsiusToGaugeUnit(value, interpretation.gaugeUnit)
    : value;
}

/**
 * Resolves a segment's full analytics profile directly from its saved configuration
 * so every gauge, linear bar, threshold band, angle, tick count, and chart matches
 * the segment card and hardware settings.
 */
export function resolveSensorProfile(segment: Segment, liveResolution?: number): SensorProfile {
  const resolution = clampAdcResolution(liveResolution ?? segment.adcResolution);
  const maxAdc = getAdcMaxValue(resolution);
  const adcSampleIntervalMs = clampAdcSampleInterval(segment.adcSampleIntervalMs);
  const adcDeltaThreshold = isJsonNumber(segment.adcDeltaThreshold) ? segment.adcDeltaThreshold : 0;
  const gapThresholdMs = Math.max(5 * 60 * 1000, adcSampleIntervalMs * 4);

  if (segment.type === "input") {
    const isSensor = segment.digitalInputSource === "sensor";
    const isPir = isSensor && segment.digitalSensorModel === "pir";
    const kind: SensorKind = isPir ? "pir" : isSensor ? "digital_sensor" : "digital_switch";
    const defaultActive = isPir ? "حرکت" : isSensor ? "فعال" : "روشن";
    const defaultInactive = isPir ? "آرام" : isSensor ? "غیرفعال" : "خاموش";

    return {
      category: "digital",
      kind,
      kindLabel: isPir ? "PIR" : isSensor ? "دیجیتال" : "کلید",
      unit: "",
      min: 0,
      max: 1,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: segment.stateLabels?.active?.trim() || defaultActive,
      inactiveLabel: segment.stateLabels?.inactive?.trim() || defaultInactive,
      isCalibratedLdr: false,
      displayMode: "text",
      gaugeTitle: "",
      gaugeStartAngle: 0,
      gaugeEndAngle: 360,
      gaugeTickCount: 32,
      gaugeCutoffs: [],
      adcSampleIntervalMs,
      adcDeltaThreshold,
      highThreshold: null,
      lowThreshold: null,
      analogRanges: [],
      gapThresholdMs,
    };
  }

  const source = segment.analogInputSource ?? "sensor";
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    source,
    resolution,
  );
  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const { adcHighThreshold, adcLowThreshold } = normalizeAdcThresholds(
    segment.adcHighThreshold,
    segment.adcLowThreshold,
    resolution,
  );

  const hasComparator = adcHighThreshold > 0;
  const highThreshold = hasComparator
    ? convertBoundToProfileValue(adcHighThreshold, source, interpretation, resolution, maxAdc)
    : null;
  const lowThreshold = hasComparator
    ? convertBoundToProfileValue(adcLowThreshold, source, interpretation, resolution, maxAdc)
    : null;

  const analogRanges: SensorZoneRange[] = (segment.rule?.analogRanges ?? [])
    .filter((range) => range.enabled !== false)
    .map((range) => {
      const a = convertBoundToProfileValue(
        range.minValue,
        source,
        interpretation,
        resolution,
        maxAdc,
      );
      const b = convertBoundToProfileValue(
        range.maxValue,
        source,
        interpretation,
        resolution,
        maxAdc,
      );
      return {
        min: Math.min(a, b),
        max: Math.max(a, b),
        tone: range.gaugeTone ?? "success",
      };
    })
    .filter((range) => range.max > range.min)
    .sort((a, b) => a.min - b.min);

  const baseAngles = {
    displayMode: interpretation.displayMode,
    gaugeTitle: interpretation.gaugeTitle,
    gaugeStartAngle: interpretation.gaugeStartAngle,
    gaugeEndAngle: interpretation.gaugeEndAngle,
    gaugeTickCount: interpretation.gaugeTickCount,
    gaugeCutoffs: interpretation.gaugeRange.cutoffs.map((c) => c.value),
    adcSampleIntervalMs,
    adcDeltaThreshold,
    highThreshold,
    lowThreshold,
    analogRanges,
    gapThresholdMs,
  };

  if (source === "resistor") {
    // The interpretation spec keeps resistors on the raw ADC scale: the segment
    // card, the analytics gauge, and the firmware rules all speak ADC.
    return {
      category: "analog",
      kind: "resistor",
      kindLabel: "مقاومت · ADC",
      unit: "ADC",
      min: 0,
      max: maxAdc,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: false,
      ...baseAngles,
      gaugeTickCount: 16,
      gaugeCutoffs: [],
    };
  }

  if (interpretation.model === "lm35") {
    const unit = normalizeLm35Unit(interpretation.gaugeUnit);
    const range = interpretation.gaugeRange;
    const min = isJsonNumber(range?.min) ? range.min : unit === "°F" ? 32 : 0;
    const max = isJsonNumber(range?.max) && range.max > min ? range.max : unit === "°F" ? 212 : 100;
    const decimals = Number.isFinite(interpretation.gaugeDecimals)
      ? Math.min(3, Math.max(0, Math.round(interpretation.gaugeDecimals)))
      : 1;

    return {
      category: "analog",
      kind: "lm35",
      kindLabel: "LM35",
      unit,
      min,
      max,
      decimals,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: false,
      ...baseAngles,
    };
  }

  if (interpretation.model === "ldr") {
    const calibrated = Boolean(interpretation.ldrCalibration?.applied);
    const unit = calibrated
      ? interpretation.gaugeUnit && interpretation.gaugeUnit !== "°C"
        ? interpretation.gaugeUnit
        : "lx"
      : "ADC";

    return {
      category: "analog",
      kind: "ldr",
      kindLabel: calibrated ? "LDR · lx" : "LDR",
      unit,
      min: displayRange.min,
      max: displayRange.max > displayRange.min ? displayRange.max : maxAdc,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: calibrated,
      ...baseAngles,
      gaugeStartAngle: 45,
      gaugeEndAngle: 315,
      gaugeTickCount: 36,
      gaugeCutoffs: [],
    };
  }

  return {
    category: "analog",
    kind: "analog_raw",
    kindLabel: "آنالوگ",
    unit: "ADC",
    min: 0,
    max: maxAdc,
    decimals: 0,
    resolution,
    maxAdc,
    activeLabel: "فعال",
    inactiveLabel: "غیرفعال",
    isCalibratedLdr: false,
    ...baseAngles,
    gaugeStartAngle: 40,
    gaugeEndAngle: 320,
    gaugeTickCount: 16,
    gaugeCutoffs: [],
  };
}
