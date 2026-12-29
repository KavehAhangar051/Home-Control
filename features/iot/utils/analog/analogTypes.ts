/**
 * @file features/iot/utils/analog/analogTypes.ts
 * @description Shared TypeScript types for analog input sources, display modes,
 * gauge ranges and LM35/LDR calibration models.
 */

export type AnalogInputSource = "sensor" | "resistor";

export type AnalogInterpretationModel = "raw" | "lm35" | "ldr";

export type AnalogDisplayMode = "text" | "gauge";

export interface AnalogInputDisplayRange {
  min: number;
  max: number;
  unit: string;
  precision: number;
}

export interface Lm35CalibrationPoint {
  id: string;
  temperatureC: number;
  rawAdc: number;
}

export interface Lm35CalibrationModel {
  /** Temperature in Celsius = slope * raw ADC + offset. */
  slope: number;
  offset: number;
  rmse: number;
  rSquared: number;
  pointCount: number;
}

export interface LdrCalibrationPoint {
  id: string;
  lux: number;
  rawAdc: number;
}

export interface LdrCalibrationModel {
  points: LdrCalibrationPoint[];
  pointCount: number;
  direction: "increasing" | "decreasing";
}

export interface LdrCalibrationConfig {
  points: LdrCalibrationPoint[];
  applied: LdrCalibrationModel | null;
}

export interface AnalogGaugeThreshold {
  id: string;
  value: number;
}

export interface AnalogGaugeRangeConfig {
  min: number;
  max: number;
  cutoffs: AnalogGaugeThreshold[];
}

export type AnalogGaugeTone = "accent" | "success" | "warning" | "danger" | "neutral";

export interface AnalogInputInterpretationConfig {
  model: AnalogInterpretationModel;
  displayMode: AnalogDisplayMode;
  gaugeTitle: string;
  gaugeUnit: string;
  gaugeDecimals: number;
  gaugeStartAngle: number;
  gaugeEndAngle: number;
  gaugeTickCount: number;
  gaugeRange: AnalogGaugeRangeConfig;
  lm35Calibration: {
    /** Legacy two-point calibration retained for backward compatibility. */
    rawAt0C: number;
    rawAt100C: number;
    points: Lm35CalibrationPoint[];
    applied: Lm35CalibrationModel | null;
  };
  /** Present only for LDR sensors; draft points do not affect readings until applied. */
  ldrCalibration?: LdrCalibrationConfig;
}

export interface AnalogInputSegmentOptions {
  source?: AnalogInputSource;
  interpretation?: AnalogInputInterpretationConfig;
  adcResolution?: number;
  adcSampleIntervalMs?: number;
  adcDeltaThreshold?: number;
  adcHighThreshold?: number;
  adcLowThreshold?: number;
}

export interface NormalizedAnalogInputConfig {
  adcResolution: number;
  adcSampleIntervalMs: number;
  adcDeltaThreshold: number;
  adcHighThreshold: number;
  adcLowThreshold: number;
}
