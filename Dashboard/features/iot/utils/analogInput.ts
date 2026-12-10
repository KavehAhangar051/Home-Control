/**
 * Domain utilities, presets, and hardware constraints for ESP32 ADC1 (`analog_input`) segments.
 * Mirrors the firmware contract defined in ANALOG_INPUT_SPEC.md.
 *
 * The implementation is split into focused modules (constants, types, ADC
 * primitives, LM35/LDR calibration, interpretation, conversion); this barrel
 * preserves the original `analogInput` public API so existing imports keep working.
 */

export {
  adcValueToPercent,
  adcValueToVoltage,
  clampAdcDeltaThreshold,
  clampAdcResolution,
  clampAdcSampleInterval,
  clampAdcValue,
  getAdcMaxValue,
  getMaxAnalogHysteresis,
  getSuggestedAnalogHysteresis,
  isValidAdc1Pin,
  normalizeAdcThresholds,
  normalizeAnalogInputConfig,
  percentToAdcValue,
} from "./analogInput.adc";
export {
  ADC_INPUT_ONLY_PINS,
  ADC1_ALLOWED_PINS,
  ANALOG_INPUT_TYPE,
  DEFAULT_ADC_DELTA_THRESHOLD,
  DEFAULT_ADC_RESOLUTION,
  DEFAULT_ADC_SAMPLE_INTERVAL_MS,
  MAX_ADC_RESOLUTION,
  MAX_ADC_SAMPLE_INTERVAL_MS,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_RULES,
  MAX_INTERPRETED_ANALOG_VALUE,
  MAX_LDR_CALIBRATION_LUX,
  MAX_LDR_CALIBRATION_POINTS,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
  MIN_ADC_DELTA_THRESHOLD,
  MIN_ADC_RESOLUTION,
  MIN_ADC_SAMPLE_INTERVAL_MS,
  MIN_LDR_CALIBRATION_LUX,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "./analogInput.constants";
export {
  analogInputDisplayDeltaToRawValue,
  analogInputDisplayToRawValue,
  analogInputRawDeltaToDisplayValue,
  analogInputRawToDisplayValue,
  getAnalogInputDisplayRange,
} from "./analogInput.conversion";
export {
  isAnalogInputSegment,
  isAnalogInputType,
  isDigitalInputSegment,
  isReadOnlyInputSegment,
  isReadOnlyInputType,
} from "./analogInput.guards";
export {
  getDefaultAnalogInputInterpretation,
  normalizeAnalogInputInterpretation,
  rescaleAnalogInputInterpretation,
} from "./analogInput.interpretation";
export { fitLdrCalibration } from "./analogInput.ldr";
export { fitLm35Calibration, getLm35CalibrationResiduals } from "./analogInput.lm35";
export type {
  AnalogDisplayMode,
  AnalogGaugeRangeConfig,
  AnalogGaugeThreshold,
  AnalogGaugeTone,
  AnalogInputDisplayRange,
  AnalogInputInterpretationConfig,
  AnalogInputSegmentOptions,
  AnalogInputSource,
  AnalogInterpretationModel,
  LdrCalibrationConfig,
  LdrCalibrationModel,
  LdrCalibrationPoint,
  Lm35CalibrationModel,
  Lm35CalibrationPoint,
  NormalizedAnalogInputConfig,
} from "./analogInput.types";
