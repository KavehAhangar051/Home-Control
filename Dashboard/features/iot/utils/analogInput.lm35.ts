import { isJsonNumber } from "@/lib/json";
import { getAdcMaxValue } from "./analogInput.adc";
import type {
  AnalogInputInterpretationConfig,
  Lm35CalibrationModel,
  Lm35CalibrationPoint,
} from "./analogInput.types";

export function defaultLm35RawAt100C(maxValue: number): number {
  const est = Math.round((maxValue * 1000) / 3100);

  return est > 1 ? est : 1;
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
    const dr = validRaw[i] - meanRaw;
    const dt = validTemp[i] - meanTemperature;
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
    const err = validTemp[i] - (slope * validRaw[i] + offset);
    residualSum += err * err;
  }

  const rmse = Math.sqrt(residualSum / count);

  const rSquared =
    totalSum <= 0 ? (residualSum <= 1e-9 ? 1 : 0) : Math.max(0, 1 - residualSum / totalSum);

  return { slope, offset, rmse, rSquared, pointCount: count };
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
