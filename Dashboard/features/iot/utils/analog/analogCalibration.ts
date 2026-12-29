/**
 * @file features/iot/utils/analog/analogCalibration.ts
 * @description Fitting and residual helpers for LM35 temperature and LDR lux
 * calibration curves.
 */

import { getAdcMaxValue } from "./analogConfig";
import { MAX_LDR_CALIBRATION_LUX, MIN_LDR_CALIBRATION_LUX } from "./analogConstants";
import type {
  LdrCalibrationModel,
  LdrCalibrationPoint,
  Lm35CalibrationModel,
  Lm35CalibrationPoint,
} from "./analogTypes";

/** Fits Celsius = slope * ADC + offset using ordinary least squares. */
export function fitLm35Calibration(
  points: readonly Lm35CalibrationPoint[],
  resolution?: number | null,
): Lm35CalibrationModel | null {
  const maxValue = getAdcMaxValue(resolution);
  const validRaw: number[] = [];
  const validTemp: number[] = [];
  let sumRaw = 0;
  let sumTemp = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p) continue;

    if (
      Number.isFinite(p.temperatureC) &&
      Number.isFinite(p.rawAdc) &&
      p.temperatureC >= 0 &&
      p.temperatureC <= 150 &&
      p.rawAdc >= 0 &&
      p.rawAdc <= maxValue
    ) {
      validRaw.push(p.rawAdc);
      validTemp.push(p.temperatureC);
      sumRaw += p.rawAdc;
      sumTemp += p.temperatureC;
    }
  }

  const count = validRaw.length;

  if (count < 2) return null;

  const meanRaw = sumRaw / count;
  const meanTemperature = sumTemp / count;
  let variance = 0;
  let covariance = 0;
  let totalSum = 0;

  for (let i = 0; i < count; i++) {
    const dr = validRaw[i]! - meanRaw;
    const dt = validTemp[i]! - meanTemperature;
    variance += dr * dr;
    covariance += dr * dt;
    totalSum += dt * dt;
  }

  if (variance <= 0) return null;

  const slope = covariance / variance;

  if (!Number.isFinite(slope) || slope <= 0) return null;
  const offset = meanTemperature - slope * meanRaw;

  let residualSum = 0;

  for (let i = 0; i < count; i++) {
    const err = validTemp[i]! - (slope * validRaw[i]! + offset);
    residualSum += err * err;
  }

  const rmse = Math.sqrt(residualSum / count);

  const rSquared =
    totalSum <= 0 ? (residualSum <= 1e-9 ? 1 : 0) : Math.max(0, 1 - residualSum / totalSum);

  return { slope, offset, rmse, rSquared, pointCount: count };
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
    if (!point) continue;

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

  const firstDelta = valid[1]!.lux - valid[0]!.lux;

  if (firstDelta === 0) return null;
  const direction = firstDelta > 0 ? "increasing" : "decreasing";

  for (let index = 1; index < valid.length; index++) {
    if (valid[index]!.rawAdc <= valid[index - 1]!.rawAdc) return null;
    const delta = valid[index]!.lux - valid[index - 1]!.lux;

    if (direction === "increasing" ? delta <= 0 : delta >= 0) return null;
  }

  return { points: valid, pointCount: valid.length, direction };
}

export function getLm35CalibrationResiduals(
  points: readonly Lm35CalibrationPoint[],
  model: Lm35CalibrationModel,
): Array<{ index: number; errorC: number; isOutlier: boolean }> {
  const threshold = Math.max(1, model.rmse * 2);

  return points.map((point, index) => {
    const errorC = point.temperatureC - (model.slope * point.rawAdc + model.offset);

    return { index, errorC, isOutlier: Math.abs(errorC) > threshold };
  });
}
