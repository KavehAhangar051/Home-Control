/**
 * @file features/iot/utils/analogInput.ts
 * @description Public entry point for the ESP32-S3 ADC1 analog input modules.
 * Re-exports constants, LM35 gauge helpers, rule limits, types, calibration,
 * interpretation, value conversion and ADC configuration behind one stable import path.
 */

export * from "./analog/analogCalibration";
export * from "./analog/analogConfig";
export * from "./analog/analogConstants";
export * from "./analog/analogInterpretation";
export * from "./analog/analogRuleLimits";
export * from "./analog/analogTypes";
export * from "./analog/analogValues";
export * from "./analog/lm35Gauge";
