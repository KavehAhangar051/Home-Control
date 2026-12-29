/**
 * @file features/iot/utils/analog/analogInterpretation.ts
 * @description Default, normalized and rescaled analog input interpretation
 * configuration (model, gauge options and calibration state).
 */

import { isJsonNumber, isJsonString } from "@/lib/json";
import { fitLdrCalibration } from "./analogCalibration";
import { getAdcMaxValue } from "./analogConfig";
import { ESP32_ADC_FULL_SCALE_MV, LM35_MAX_C } from "./analogConstants";
import {
  defaultLm35RawAt100C,
  isValidAppliedLm35,
  normalizeLdrPointList,
} from "./analogInterpretationInternals";
import type {
  AnalogDisplayMode,
  AnalogGaugeThreshold,
  AnalogInputInterpretationConfig,
  AnalogInputSource,
  AnalogInterpretationModel,
  Lm35CalibrationModel,
  Lm35CalibrationPoint,
} from "./analogTypes";
import {
  computeSmartGaugeTickCount,
  getLm35UnitBounds,
  normalizeLm35Unit,
} from "./lm35Gauge";

/**
 * LM35 outputs 10mV/°C. This starting point estimates the ADC count for 100°C
 * from the ESP32 original-chip ADC_11db range (~3100mV); calibrate on the target board.
 */
export function getDefaultAnalogInputInterpretation(
  resolution?: number | null,
): AnalogInputInterpretationConfig {
  const maxValue = getAdcMaxValue(resolution);

  return {
    model: "raw",
    displayMode: "text",
    gaugeTitle: "Cabin",
    gaugeUnit: "°C",
    gaugeDecimals: 1,
    gaugeStartAngle: 40,
    gaugeEndAngle: 320,
    gaugeTickCount: 60,
    gaugeRange: {
      min: 0,
      max: 100,
      cutoffs: [
        { id: "threshold-1", value: 18 },
        { id: "threshold-2", value: 28 },
        { id: "threshold-3", value: 35 },
      ],
    },
    lm35Calibration: {
      rawAt0C: 0,
      rawAt100C: Math.max(1, Math.round((maxValue * 1000) / ESP32_ADC_FULL_SCALE_MV)),
      points: [],
      applied: null,
    },
  };
}

export function normalizeAnalogInputInterpretation(
  raw?: {
    model?: AnalogInterpretationModel;
    displayMode?: AnalogDisplayMode;
    gaugeTitle?: string;
    gaugeUnit?: string;
    gaugeDecimals?: number;
    gaugeStartAngle?: number;
    gaugeEndAngle?: number;
    gaugeTickCount?: number;
    gaugeRange?: {
      min?: number;
      max?: number;
      cutoffs?: Array<{ id?: string; value?: number }>;
    };
    lm35Calibration?: {
      rawAt0C?: number;
      rawAt100C?: number;
      points?: Array<{ id?: string; temperatureC?: number; rawAdc?: number }>;
      applied?: Partial<Lm35CalibrationModel> | null;
    };
    ldrCalibration?: {
      points?: Array<{ id?: string; lux?: number; rawAdc?: number }>;
      applied?: { points?: Array<{ id?: string; lux?: number; rawAdc?: number }> } | null;
    };
  } | null,
  source: AnalogInputSource = "sensor",
  resolution?: number | null,
): AnalogInputInterpretationConfig {
  if (!raw) {
    return getDefaultAnalogInputInterpretation(resolution);
  }

  const maxValue = getAdcMaxValue(resolution);
  const defaultRawAt100C = defaultLm35RawAt100C(maxValue);
  const rawLm35 = raw.lm35Calibration;
  const rawZero = rawLm35?.rawAt0C;
  const rawHundred = rawLm35?.rawAt100C;

  const rawAt0C = Number.isFinite(rawZero)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawZero))))
    : 0;

  const rawAt100C = Number.isFinite(rawHundred)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawHundred))))
    : defaultRawAt100C;

  const calibrationIsValid = rawAt100C > rawAt0C;

  const points: Lm35CalibrationPoint[] = [];
  const rawPoints = rawLm35?.points;

  if (Array.isArray(rawPoints) && rawPoints.length > 0) {
    for (let i = 0; i < rawPoints.length && points.length < 32; i++) {
      const point = rawPoints[i];

      if (
        !point ||
        !isJsonNumber(point.temperatureC) ||
        !isJsonNumber(point.rawAdc) ||
        point.temperatureC < 0 ||
        point.temperatureC > 150
      ) {
        continue;
      }

      const roundedAdc = Math.round(point.rawAdc);
      const clampedAdc = roundedAdc < 0 ? 0 : roundedAdc > maxValue ? maxValue : roundedAdc;

      points.push({
        id: point.id?.trim() || `legacy-point-${points.length + 1}`,
        temperatureC: point.temperatureC,
        rawAdc: clampedAdc,
      });
    }
  }

  const resolvedModel: AnalogInterpretationModel =
    source !== "sensor"
      ? "raw"
      : raw.model === "lm35"
        ? "lm35"
        : raw.model === "ldr"
          ? "ldr"
          : "raw";

  const rawGaugeUnit = isJsonString(raw.gaugeUnit) ? raw.gaugeUnit.trim().slice(0, 10) : "";
  const gaugeUnit =
    resolvedModel === "lm35" ? normalizeLm35Unit(rawGaugeUnit) : rawGaugeUnit || "°C";
  const rangeBounds =
    resolvedModel === "lm35" ? getLm35UnitBounds(gaugeUnit) : { min: 0, max: LM35_MAX_C };
  const defaultMax = resolvedModel === "lm35" && gaugeUnit === "°F" ? 212 : 100;

  const rawGaugeRange = raw.gaugeRange;
  const rawGaugeMin = rawGaugeRange?.min;
  const rawGaugeMax = rawGaugeRange?.max;
  const rawGaugeCutoffs = rawGaugeRange?.cutoffs;

  const gaugeMin = Number.isFinite(rawGaugeMin)
    ? Math.min(rangeBounds.max - 1, Math.max(rangeBounds.min, Number(rawGaugeMin)))
    : rangeBounds.min;

  const gaugeMax = Number.isFinite(rawGaugeMax)
    ? Math.min(rangeBounds.max, Math.max(gaugeMin + 1, Number(rawGaugeMax)))
    : Math.max(gaugeMin + 1, defaultMax);

  let gaugeCutoffs: AnalogGaugeThreshold[];

  if (Array.isArray(rawGaugeCutoffs)) {
    const validCutoffs: AnalogGaugeThreshold[] = [];

    for (let i = 0; i < rawGaugeCutoffs.length; i++) {
      const cutoff = rawGaugeCutoffs[i];

      if (
        cutoff &&
        isJsonNumber(cutoff.value) &&
        cutoff.value > gaugeMin &&
        cutoff.value < gaugeMax
      ) {
        validCutoffs.push({
          id: cutoff.id?.trim() || `threshold-${i + 1}`,
          value: cutoff.value,
        });
      }
    }

    if (validCutoffs.length > 1) {
      validCutoffs.sort((left, right) => left.value - right.value);
    }

    gaugeCutoffs = [];

    for (let i = 0; i < validCutoffs.length && gaugeCutoffs.length < 4; i++) {
      const cutoff = validCutoffs[i]!;
      if (i === 0 || cutoff.value !== validCutoffs[i - 1]!.value) {
        gaugeCutoffs.push(cutoff);
      }
    }
  } else {
    gaugeCutoffs = [
      { id: "threshold-1", value: 18 },
      { id: "threshold-2", value: 28 },
      { id: "threshold-3", value: 35 },
    ].filter((cutoff) => cutoff.value > gaugeMin && cutoff.value < gaugeMax);
  }

  const candidate = rawLm35?.applied;

  const applied = isValidAppliedLm35(candidate)
    ? {
        slope: candidate.slope,
        offset: candidate.offset,
        rmse: candidate.rmse,
        rSquared: Math.min(1, Math.max(0, candidate.rSquared)),
        pointCount: candidate.pointCount,
      }
    : null;

  const gaugeTitle = isJsonString(raw.gaugeTitle) ? raw.gaugeTitle.trim().slice(0, 32) : "";

  const gaugeStartAngle = isJsonNumber(raw.gaugeStartAngle)
    ? Math.min(360, Math.max(-360, raw.gaugeStartAngle))
    : 40;

  const gaugeEndAngle = isJsonNumber(raw.gaugeEndAngle)
    ? Math.min(360, Math.max(-360, raw.gaugeEndAngle))
    : 320;

  const gaugeDecimals = isJsonNumber(raw.gaugeDecimals)
    ? Math.min(2, Math.max(0, Math.round(raw.gaugeDecimals)))
    : 1;

  const gaugeTickCount = isJsonNumber(raw.gaugeTickCount)
    ? Math.min(120, Math.max(0, Math.round(raw.gaugeTickCount)))
    : resolvedModel === "lm35"
      ? computeSmartGaugeTickCount(gaugeMin, gaugeMax, gaugeUnit)
      : 60;

  const displayMode: AnalogDisplayMode =
    raw.displayMode === "gauge"
      ? "gauge"
      : raw.displayMode === "text"
        ? "text"
        : resolvedModel === "lm35"
          ? "gauge"
          : "text";

  const normalized: AnalogInputInterpretationConfig = {
    model: resolvedModel,
    displayMode,
    gaugeTitle: gaugeTitle || "Cabin",
    gaugeUnit,
    gaugeDecimals,
    gaugeStartAngle,
    gaugeEndAngle,
    gaugeTickCount,
    gaugeRange: { min: gaugeMin, max: gaugeMax, cutoffs: gaugeCutoffs },
    lm35Calibration: {
      rawAt0C: calibrationIsValid ? rawAt0C : 0,
      rawAt100C: calibrationIsValid ? rawAt100C : defaultRawAt100C,
      points,
      applied,
    },
  };

  if (raw.model === "ldr" || raw.ldrCalibration) {
    const ldrPoints = normalizeLdrPointList(raw.ldrCalibration?.points, maxValue);
    const rawAppliedPoints = raw.ldrCalibration?.applied?.points;

    const ldrApplied =
      Array.isArray(rawAppliedPoints) && rawAppliedPoints.length >= 2
        ? fitLdrCalibration(normalizeLdrPointList(rawAppliedPoints, maxValue), resolution)
        : null;

    normalized.ldrCalibration = { points: ldrPoints, applied: ldrApplied };
  }

  return normalized;
}

export function rescaleAnalogInputInterpretation(
  interpretation: AnalogInputInterpretationConfig,
  source: AnalogInputSource,
  fromResolution: number,
  toResolution: number,
): AnalogInputInterpretationConfig {
  const fromMax = getAdcMaxValue(fromResolution);
  const toMax = getAdcMaxValue(toResolution);

  const rescaled: AnalogInputInterpretationConfig = {
    ...interpretation,
    lm35Calibration: {
      ...interpretation.lm35Calibration,
      rawAt0C: Math.round((interpretation.lm35Calibration.rawAt0C / fromMax) * toMax),
      rawAt100C: Math.round((interpretation.lm35Calibration.rawAt100C / fromMax) * toMax),
      points: interpretation.lm35Calibration.points.map((point) => ({
        ...point,
        rawAdc: Math.round((point.rawAdc / fromMax) * toMax),
      })),
      applied: interpretation.lm35Calibration.applied
        ? {
            ...interpretation.lm35Calibration.applied,
            slope: interpretation.lm35Calibration.applied.slope * (fromMax / toMax),
          }
        : null,
    },
  };

  if (interpretation.ldrCalibration) {
    rescaled.ldrCalibration = {
      points: interpretation.ldrCalibration.points.map((point) => ({
        ...point,
        rawAdc: Math.round((point.rawAdc / fromMax) * toMax),
      })),
      applied: interpretation.ldrCalibration.applied
        ? {
            ...interpretation.ldrCalibration.applied,
            points: interpretation.ldrCalibration.applied.points.map((point) => ({
              ...point,
              rawAdc: Math.round((point.rawAdc / fromMax) * toMax),
            })),
          }
        : null,
    };
  }

  return normalizeAnalogInputInterpretation(rescaled, source, toResolution);
}
