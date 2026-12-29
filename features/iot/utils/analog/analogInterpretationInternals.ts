/**
 * @file features/iot/utils/analog/analogInterpretationInternals.ts
 * @description Internal interpretation helpers shared by normalization, value
 * conversion and gauge summaries. Not re-exported from the public barrel.
 */

import { isJsonNumber } from "@/lib/json";
import { fitLdrCalibration } from "./analogCalibration";
import {
  ESP32_ADC_FULL_SCALE_MV,
  MAX_LDR_CALIBRATION_LUX,
  MAX_LDR_CALIBRATION_POINTS,
  MIN_LDR_CALIBRATION_LUX,
} from "./analogConstants";
import type {
  AnalogInputInterpretationConfig,
  LdrCalibrationPoint,
  Lm35CalibrationModel,
} from "./analogTypes";

export function defaultLm35RawAt100C(maxValue: number): number {
  const est = Math.round((maxValue * 1000) / ESP32_ADC_FULL_SCALE_MV);

  return est > 1 ? est : 1;
}

export function normalizeLdrPointList(
  values: Array<{ id?: string; lux?: number; rawAdc?: number }> | undefined,
  maxValue: number,
): LdrCalibrationPoint[] {
  if (!Array.isArray(values) || values.length === 0) return [];

  const result: LdrCalibrationPoint[] = [];

  for (let i = 0; i < values.length && result.length < MAX_LDR_CALIBRATION_POINTS; i++) {
    const point = values[i];

    if (
      !point ||
      !isJsonNumber(point.lux) ||
      point.lux < MIN_LDR_CALIBRATION_LUX ||
      point.lux > MAX_LDR_CALIBRATION_LUX ||
      !isJsonNumber(point.rawAdc)
    ) {
      continue;
    }

    const roundedAdc = Math.round(point.rawAdc);
    const clampedAdc = roundedAdc < 0 ? 0 : roundedAdc > maxValue ? maxValue : roundedAdc;

    result.push({
      id: point.id?.trim() || `ldr-point-${result.length + 1}`,
      lux: point.lux,
      rawAdc: clampedAdc,
    });
  }

  return result;
}

export function isValidAppliedLm35(
  candidate: Partial<Lm35CalibrationModel> | null | undefined,
): candidate is Lm35CalibrationModel {
  return (
    candidate !== null &&
    candidate !== undefined &&
    isJsonNumber(candidate.slope) &&
    candidate.slope > 0 &&
    isJsonNumber(candidate.offset) &&
    isJsonNumber(candidate.rmse) &&
    candidate.rmse >= 0 &&
    isJsonNumber(candidate.rSquared) &&
    isJsonNumber(candidate.pointCount) &&
    Number.isInteger(candidate.pointCount) &&
    candidate.pointCount >= 2
  );
}

/**
 * Validates that an LDR applied points list is already sorted ascending by rawAdc,
 * strictly monotonic in lux, and within ADC/lux bounds. Returns 1 for increasing lux,
 * -1 for decreasing lux, or 0 if slow-path normalization/sorting is needed.
 */
export function checkFastLdrPointsDirection(
  points: readonly LdrCalibrationPoint[],
  maxValue: number,
): -1 | 0 | 1 {
  const len = points.length;

  if (len < 2 || len > MAX_LDR_CALIBRATION_POINTS) return 0;

  const p0 = points[0];

  if (
    !p0 ||
    !Number.isInteger(p0.rawAdc) ||
    p0.rawAdc < 0 ||
    p0.rawAdc > maxValue ||
    !Number.isFinite(p0.lux) ||
    p0.lux < MIN_LDR_CALIBRATION_LUX ||
    p0.lux > MAX_LDR_CALIBRATION_LUX
  ) {
    return 0;
  }

  let direction: -1 | 0 | 1 = 0;
  let prevRaw = p0.rawAdc;
  let prevLux = p0.lux;

  for (let i = 1; i < len; i++) {
    const p = points[i];

    if (
      !p ||
      !Number.isInteger(p.rawAdc) ||
      p.rawAdc <= prevRaw ||
      p.rawAdc > maxValue ||
      !Number.isFinite(p.lux) ||
      p.lux < MIN_LDR_CALIBRATION_LUX ||
      p.lux > MAX_LDR_CALIBRATION_LUX
    ) {
      return 0;
    }

    const delta = p.lux - prevLux;

    if (delta === 0) return 0;

    if (direction === 0) {
      direction = delta > 0 ? 1 : -1;
    } else if (direction === 1 ? delta <= 0 : delta >= 0) {
      return 0;
    }

    prevRaw = p.rawAdc;
    prevLux = p.lux;
  }

  return direction;
}

export function interpolateMonotonicLdr(
  value: number,
  points: readonly LdrCalibrationPoint[],
  inputIsRaw: boolean,
  ascending: boolean,
): number {
  const len = points.length;

  if (inputIsRaw) {
    // points are guaranteed strictly ascending by rawAdc
    if (value <= points[0]!.rawAdc) return points[0]!.lux;

    const last = points[len - 1]!;

    if (value >= last.rawAdc) return last.lux;

    for (let i = 1; i < len; i++) {
      const upper = points[i]!;

      if (value > upper.rawAdc) continue;

      const lower = points[i - 1]!;
      const ratio = (value - lower.rawAdc) / (upper.rawAdc - lower.rawAdc);

      return lower.lux + ratio * (upper.lux - lower.lux);
    }

    return last.lux;
  }

  // input is lux -> output is rawAdc; points are monotonic ascending or descending in lux
  if (ascending) {
    if (value <= points[0]!.lux) return points[0]!.rawAdc;

    const last = points[len - 1]!;

    if (value >= last.lux) return last.rawAdc;

    for (let i = 1; i < len; i++) {
      const upper = points[i]!;

      if (value > upper.lux) continue;

      const lower = points[i - 1]!;
      const ratio = (value - lower.lux) / (upper.lux - lower.lux);

      return lower.rawAdc + ratio * (upper.rawAdc - lower.rawAdc);
    }

    return last.rawAdc;
  }

  // Descending lux: points[len - 1].lux is min, points[0].lux is max
  const last = points[len - 1]!;

  if (value <= last.lux) return last.rawAdc;

  if (value >= points[0]!.lux) return points[0]!.rawAdc;

  for (let i = len - 2; i >= 0; i--) {
    const upper = points[i]!;

    if (value > upper.lux) continue;

    const lower = points[i + 1]!;
    const ratio = (value - lower.lux) / (upper.lux - lower.lux);

    return lower.rawAdc + ratio * (upper.rawAdc - lower.rawAdc);
  }

  return points[0]!.rawAdc;
}

export function resolveLm35TwoPointBounds(
  interpretation: AnalogInputInterpretationConfig,
  maxValue: number,
): { rawAt0C: number; rawAt100C: number } {
  const rawZero = interpretation.lm35Calibration?.rawAt0C;
  const rawHundred = interpretation.lm35Calibration?.rawAt100C;
  const def100 = defaultLm35RawAt100C(maxValue);

  const rawAt0C = Number.isFinite(rawZero)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawZero))))
    : 0;

  const rawAt100C = Number.isFinite(rawHundred)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawHundred))))
    : def100;

  return rawAt100C > rawAt0C ? { rawAt0C, rawAt100C } : { rawAt0C: 0, rawAt100C: def100 };
}

export function resolveLdrAppliedForEval(
  interpretation: AnalogInputInterpretationConfig,
  maxValue: number,
  resolution?: number | null,
): { points: readonly LdrCalibrationPoint[]; ascending: boolean } | null {
  const rawAppliedPoints = interpretation.ldrCalibration?.applied?.points;

  if (!Array.isArray(rawAppliedPoints) || rawAppliedPoints.length < 2) {
    return null;
  }

  const fastDir = checkFastLdrPointsDirection(rawAppliedPoints, maxValue);

  if (fastDir !== 0) {
    return { points: rawAppliedPoints, ascending: fastDir === 1 };
  }

  const fitted = fitLdrCalibration(normalizeLdrPointList(rawAppliedPoints, maxValue), resolution);

  if (!fitted) return null;

  return { points: fitted.points, ascending: fitted.direction === "increasing" };
}
