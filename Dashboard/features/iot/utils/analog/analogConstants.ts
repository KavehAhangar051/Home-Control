/**
 * @file features/iot/utils/analog/analogConstants.ts
 * @description Protocol bounds, pin allow-lists and LM35/LDR hardware constants
 * for ESP32-S3 ADC1 (`analog_input`) segments.
 */

import { GENERATED_PROTOCOL_BOUNDS } from "@/features/iot/services/mqtt/protocol.generated";

export const ANALOG_INPUT_TYPE = "analog_input" as const;

/** Hardware-enforced ESP32-S3 ADC1 GPIO pins (GPIO 1..10; ADC2 pins conflict with WiFi and are rejected by firmware). */
export const ADC1_ALLOWED_PINS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Input-only ADC1 pins (none in 0..39 on ESP32-S3; retained empty for shared selector compatibility). */
export const ADC_INPUT_ONLY_PINS: ReadonlySet<number> = new Set();

export const MIN_ADC_RESOLUTION = GENERATED_PROTOCOL_BOUNDS.MIN_ADC_RESOLUTION;
export const MAX_ADC_RESOLUTION = GENERATED_PROTOCOL_BOUNDS.MAX_ADC_RESOLUTION;
export const DEFAULT_ADC_RESOLUTION = GENERATED_PROTOCOL_BOUNDS.DEFAULT_ADC_RESOLUTION;

export const MIN_ADC_SAMPLE_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MIN_ADC_SAMPLE_INTERVAL_MS;
export const MAX_ADC_SAMPLE_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MAX_ADC_SAMPLE_INTERVAL_MS;

export const DEFAULT_ADC_SAMPLE_INTERVAL_MS =
  GENERATED_PROTOCOL_BOUNDS.DEFAULT_ADC_SAMPLE_INTERVAL_MS;

export const MIN_ADC_DELTA_THRESHOLD = GENERATED_PROTOCOL_BOUNDS.MIN_ADC_DELTA_THRESHOLD;
export const DEFAULT_ADC_DELTA_THRESHOLD = GENERATED_PROTOCOL_BOUNDS.DEFAULT_ADC_DELTA_THRESHOLD;
const MAX_ANALOG_VALUE_LIMIT = 200000;
export const MAX_INTERPRETED_ANALOG_VALUE = MAX_ANALOG_VALUE_LIMIT;
export const MIN_LDR_CALIBRATION_LUX = 0;
export const MAX_LDR_CALIBRATION_LUX = MAX_ANALOG_VALUE_LIMIT;
export const MAX_LDR_CALIBRATION_POINTS = 32;

/** Standard LM35 linear output scale factor (`10 mV/°C`; 150°C = 1.50V). */
export const LM35_MV_PER_C = 10;
export const LM35_MIN_C = 0;
export const LM35_MAX_C = 150;
export const LM35_MAX_VOLTAGE_V = (LM35_MAX_C * LM35_MV_PER_C) / 1000;
export const DEFAULT_LM35_SAMPLE_INTERVAL_MS = 1000;
export const DEFAULT_LM35_DELTA_C = 0.5;

/**
 * Nominal ESP32 / ESP32-S3 ADC_11db full-scale voltage in millivolts (~3.10V).
 * Shared by both default LM35 temperature math and displayed ADC voltage estimates
 * so 150°C (1.50V) and raw ADC voltage readouts never disagree.
 */
export const ESP32_ADC_FULL_SCALE_MV = 3100;
