/**
 * Hardware constants and firmware limits for ESP32 ADC1 (`analog_input`) segments.
 * Mirrors the firmware contract defined in ANALOG_INPUT_SPEC.md.
 *
 * Internal-only constants are exported here solely for reuse across the
 * analogInput modules; they are not part of the public `analogInput` API.
 */

export const ANALOG_INPUT_TYPE = "analog_input" as const;

/** Hardware-enforced ADC1 GPIO pins (ADC2 pins conflict with WiFi and are rejected by firmware). */
export const ADC1_ALLOWED_PINS: readonly number[] = [32, 33, 34, 35, 36, 39];

export const ADC1_ALLOWED_PIN_SET: ReadonlySet<number> = new Set(ADC1_ALLOWED_PINS);

/** Input-only ADC1 pins without internal pull-up/down resistors (ideal for analog sensors). */
export const ADC_INPUT_ONLY_PINS: ReadonlySet<number> = new Set([34, 35, 36, 39]);

export const MIN_ADC_RESOLUTION = 8;
export const MAX_ADC_RESOLUTION = 12;
export const DEFAULT_ADC_RESOLUTION = 12;

export const MIN_ADC_SAMPLE_INTERVAL_MS = 50;
export const MAX_ADC_SAMPLE_INTERVAL_MS = 60000;
export const DEFAULT_ADC_SAMPLE_INTERVAL_MS = 500;

export const MIN_ADC_DELTA_THRESHOLD = 1;
export const DEFAULT_ADC_DELTA_THRESHOLD = 40;
export const MAX_ANALOG_VALUE_LIMIT = 200000;
export const MAX_INTERPRETED_ANALOG_VALUE = MAX_ANALOG_VALUE_LIMIT;
export const MIN_LDR_CALIBRATION_LUX = 0;
export const MAX_LDR_CALIBRATION_LUX = MAX_ANALOG_VALUE_LIMIT;
export const MAX_LDR_CALIBRATION_POINTS = 32;

export const DEFAULT_ADC_HIGH_THRESHOLD = 0;
export const DEFAULT_ADC_LOW_THRESHOLD = 0;

export const ADC_REFERENCE_VOLTAGE = 3.3;

export const RULE_TRIGGER_DOUBLE_CLICK = -1 as const;
export const MAX_ANALOG_RANGE_RULES = 6;
export const MAX_RULE_ACTIONS_PER_SIDE = 12;
export const MAX_ANALOG_RANGE_ACTIONS_PER_EDGE = 6;
export const MAX_RULE_CONDITIONS_PER_ACTION = 4;
export const DEFAULT_ANALOG_HYSTERESIS_12BIT = 30;
export const DEFAULT_ANALOG_HYSTERESIS_8BIT = 5;
