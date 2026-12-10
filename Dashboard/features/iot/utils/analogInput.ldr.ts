import { isJsonNumber } from "@/lib/json";
import { getAdcMaxValue } from "./analogInput.adc";
import {
  MAX_LDR_CALIBRATION_LUX,
  MAX_LDR_CALIBRATION_POINTS,
  MIN_LDR_CALIBRATION_LUX,
} from "./analogInput.constants";
import type {
  AnalogInputInterpretationConfig,
  LdrCalibrationModel,
  LdrCalibrationPoint,
} from "./analogInput.types";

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
    if (value <= points[0].rawAdc) return points[0].lux;

    const last = points[len - 1];

    if (value >= last.rawAdc) return last.lux;

    for (let i = 1; i < len; i++) {
      const upper = points[i];

      if (value > upper.rawAdc) continue;

      const lower = points[i - 1];
      const ratio = (value - lower.rawAdc) / (upper.rawAdc - lower.rawAdc);

      return lower.lux + ratio * (upper.lux - lower.lux);
    }

    return last.lux;
  }

  // input is lux -> output is rawAdc; points are monotonic ascending or descending in lux
  if (ascending) {
    if (value <= points[0].lux) return points[0].rawAdc;

    const last = points[len - 1];

    if (value >= last.lux) return last.rawAdc;

    for (let i = 1; i < len; i++) {
      const upper = points[i];

      if (value > upper.lux) continue;

      const lower = points[i - 1];
      const ratio = (value - lower.lux) / (upper.lux - lower.lux);

      return lower.rawAdc + ratio * (upper.rawAdc - lower.rawAdc);
    }

    return last.rawAdc;
  }

  // Descending lux: points[len - 1].lux is min, points[0].lux is max
  const last = points[len - 1];

  if (value <= last.lux) return last.rawAdc;

  if (value >= points[0].lux) return points[0].rawAdc;

  for (let i = len - 2; i >= 0; i--) {
    const upper = points[i];

    if (value > upper.lux) continue;

    const lower = points[i + 1];
    const ratio = (value - lower.lux) / (upper.lux - lower.lux);

    return lower.rawAdc + ratio * (upper.rawAdc - lower.rawAdc);
  }

  return points[0].rawAdc;
}

/**
 * Validates a monotonic ADC-to-lux curve captured with a reference lux meter.
 * Either voltage-divider orientation is supported without assuming a resistor
 * value or a particular ESP32 ADC transfer curve.
 */
export function fitLdrCalibration(
  points: readonly LdrCalibrationPoint[],
  resolution?: number | null,
): LdrCalibrationModel | null {
  const maxValue = getAdcMaxValue(resolution);
  const valid: LdrCalibrationPoint[] = [];
  let isSorted = true;
  let prevRaw = -1;

  for (let i = 0; i < points.length; i++) {
    const point = points[i];

    if (
      Number.isInteger(point.rawAdc) &&
      point.rawAdc >= 0 &&
      point.rawAdc <= maxValue &&
      Number.isFinite(point.lux) &&
      point.lux >= MIN_LDR_CALIBRATION_LUX &&
      point.lux <= MAX_LDR_CALIBRATION_LUX
    ) {
      if (point.rawAdc < prevRaw) isSorted = false;
      prevRaw = point.rawAdc;
      valid.push({ id: point.id, lux: point.lux, rawAdc: point.rawAdc });
    }
  }

  if (valid.length < 2) return null;

  if (!isSorted) {
    valid.sort((left, right) => left.rawAdc - right.rawAdc);
  }

  const firstDelta = valid[1].lux - valid[0].lux;

  if (firstDelta === 0) return null;
  const direction = firstDelta > 0 ? "increasing" : "decreasing";

  for (let index = 1; index < valid.length; index++) {
    if (valid[index].rawAdc <= valid[index - 1].rawAdc) return null;
    const delta = valid[index].lux - valid[index - 1].lux;

    if (direction === "increasing" ? delta <= 0 : delta >= 0) return null;
  }

  return { points: valid, pointCount: valid.length, direction };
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
