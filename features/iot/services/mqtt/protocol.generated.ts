/**
 * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.
 * Source: protocol/binary-protocol.schema.json
 * Generator: node scripts/generate-binary-protocol.mjs
 */

export const GENERATED_MQTT_OPCODES = {
  /** Single pin toggle/set command ([0x01][pin:u8][state:u8][timer:i32LE]) */
  TOGGLE_PIN: 0x01,
  /** Add local GPIO segment configuration with optional trailing PWM (5B) or ADC (9B) metadata */
  ADD_SEGMENT: 0x02,
  /** Delete segment by ID with optional trailing pin fallback byte */
  DELETE_SEGMENT: 0x03,
  /** Client presence ping ([0x04][online:u8]) */
  PRESENCE: 0x04,
  /** Update digital automation rule (11-byte boolean actions) */
  UPDATE_RULE: 0x05,
  /** Automation / cloud WebSocket single pin toggle ([0x06][pin:u8][state:u8]) */
  AUTOMATION_TOGGLE: 0x06,
  /** Batch toggle pins (6B/action over MQTT, compact 2B/action over cloud WebSocket) */
  BATCH_PINS: 0x08,
  /** Request full firmware state synchronization ([0x09]) */
  SYNC_REQUEST: 0x09,
  /** Set PWM duty cycle for analog_output pin (8B full or 4B compact WS frame) */
  SET_ANALOG_OUTPUT: 0x0a,
  /** Update automation rule with 13-byte analog targetValue actions */
  UPDATE_RULE_ANALOG: 0x0b,
  /** Live update ADC1 sampling, delta, Schmitt-Trigger thresholds, and optional resolution */
  UPDATE_ANALOG_INPUT_CONFIG: 0x0c,
  /** Force immediate ADC1 sensor readout bypassing sampleIntervalMs/deltaThreshold */
  READ_ANALOG_INPUT: 0x0d,
  /** Live update multi-range rules (max 6 x 12-byte records) for analog_input pin */
  UPDATE_ANALOG_RANGE_RULES: 0x0e,
  /** Register or update Auxiliary ESP node (MAC + capacity + chip + UTF-8 name) */
  UPSERT_AUX_NODE: 0x0f,
  /** Delete Auxiliary ESP node (with cascade flag & optional 6B MAC fallback) */
  DELETE_AUX_NODE: 0x10,
  /** Add virtual segment bound to Auxiliary ESP node & remote GPIO */
  ADD_VIRTUAL_SEGMENT: 0x11,
  /** Update digital input automation rule with guard conditions & up to 12 actions/side */
  UPDATE_RULE_CONDITIONAL: 0x12,
  /** Legacy conditional multi-range rules for analog_input pin */
  UPDATE_ANALOG_RANGE_RULES_CONDITIONAL: 0x13,
  /** Update analog_input ranges with independent ordered enter/exit action lists & conditions */
  UPDATE_ANALOG_RANGE_RULES_V3: 0x14,
  /** Direct ESP32 autonomous lighting effect start/stop control */
  LIGHTING_EFFECT: 0x15,
  /** Create or update generic hardware bus (UART/I2C/SPI) with pins and clock/baud */
  UPSERT_BUS: 0x16,
  /** Delete generic hardware bus (optional cascade delete of bound codes and rules) */
  DELETE_BUS: 0x17,
  /** Create or update variable-length RX matcher or TX command code for a hardware bus */
  UPSERT_BUS_CODE: 0x18,
  /** Delete a stored bus RX/TX code by codeId */
  DELETE_BUS_CODE: 0x19,
  /** Compact 3-byte trigger to transmit a stored bus code ([0x1A][busId:u8][codeId:u8]) */
  SEND_BUS_CODE: 0x1a,
  /** Transmit variable-length ad-hoc payload directly on a configured hardware bus */
  BUS_SEND_RAW: 0x1b,
  /** Bind a bus RX matched code with guard conditions to a digital/analog/bus-TX action */
  UPSERT_BUS_RULE: 0x1c,
  /** Delete a bus automation rule by ruleId */
  DELETE_BUS_RULE: 0x1d,
  /** Start Local WebSocket firmware OTA session ([0x1E][totalSize:u32LE][sha256:32B]) */
  OTA_BEGIN: 0x1e,
  /** Stream sequential firmware chunk to inactive OTA partition ([0x1F][offset:u32LE][len:u16LE][data]) */
  OTA_CHUNK: 0x1f,
  /** Verify SHA-256, activate inactive OTA partition, and schedule safe reboot ([0x20]) */
  OTA_FINISH: 0x20,
  /** Abort an active Local WebSocket OTA session ([0x21]) */
  OTA_ABORT: 0x21,
} as const;

export const GENERATED_PROTOCOL_FLAGS = {
  PIN_STATE_LOW: 0x00,
  PIN_STATE_HIGH: 0x01,
  AUX_NODE_DELETE_CASCADE_FLAG: 0x01,
  LIGHTING_EFFECT_CMD_STOP: 0x00,
  LIGHTING_EFFECT_CMD_START: 0x01,
  RULE_CONDITION_COUNT_MASK: 0x0f,
  RULE_CONDITION_LOGIC_AND_MASK: 0x00,
  RULE_CONDITION_LOGIC_OR_MASK: 0x10,
  ANALOG_RANGE_FLAG_ENABLED: 0x01,
  ANALOG_RANGE_FLAG_HAS_PROPORTIONAL: 0x02,
  ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT: 0x04,
  BUS_FLAG_ENABLED: 0x01,
  BUS_DELETE_CASCADE_FLAG: 0x01,
  BUS_CODE_FLAG_ENABLED: 0x01,
} as const;

export const GENERATED_PROTOCOL_SIZES = {
  PIN_COMMAND_BUFFER_SIZE: 7,
  AUTOMATION_PIN_MIN_SIZE: 3,
  PRESENCE_FRAME_SIZE: 2,
  SYNC_REQUEST_FRAME_SIZE: 1,
  ANALOG_COMMAND_COMPACT_SIZE: 4,
  ANALOG_COMMAND_BUFFER_SIZE: 8,
  ADD_SEGMENT_HEADER_SIZE: 3,
  ADD_SEGMENT_MIN_FRAME_SIZE: 6,
  ADD_VIRTUAL_SEGMENT_HEADER_SIZE: 5,
  ADD_VIRTUAL_SEGMENT_MIN_FRAME_SIZE: 8,
  DELETE_SEGMENT_MIN_FRAME_SIZE: 2,
  ANALOG_SEGMENT_EXT_SIZE: 5,
  ANALOG_INPUT_SEGMENT_EXT_SIZE: 9,
  ANALOG_INPUT_CONFIG_BASE_SIZE: 10,
  ANALOG_INPUT_CONFIG_WITH_RES_SIZE: 11,
  READ_ANALOG_INPUT_BUFFER_SIZE: 2,
  UPSERT_AUX_NODE_HEADER_SIZE: 10,
  DELETE_AUX_NODE_MIN_SIZE: 2,
  DELETE_AUX_NODE_BASE_SIZE: 3,
  DELETE_AUX_NODE_WITH_MAC_SIZE: 9,
  ANALOG_RANGE_HEADER_SIZE: 3,
  ANALOG_RANGE_RECORD_SIZE: 12,
  ANALOG_RANGE_V3_RECORD_HEADER_SIZE: 10,
  ANALOG_RANGE_ACTION_SIZE: 5,
  ANALOG_RANGE_PROPORTIONAL_ACTION_SIZE: 6,
  BATCH_HEADER_SIZE: 2,
  BATCH_ACTION_SIZE: 6,
  BATCH_COMPACT_WS_ACTION_SIZE: 2,
  RULE_FRAME_MIN_SIZE: 4,
  RULE_ACTION_SIZE: 11,
  RULE_ANALOG_ACTION_SIZE: 13,
  RULE_CONDITIONAL_ACTION_BASE_SIZE: 14,
  RULE_CONDITION_SIZE: 6,
  RULE_EFFECT_TRAILER_SIZE: 6,
  LIGHTING_EFFECT_STOP_HEADER_SIZE: 4,
  LIGHTING_EFFECT_START_HEADER_SIZE: 12,
  UPSERT_BUS_FRAME_SIZE: 12,
  DELETE_BUS_FRAME_SIZE: 3,
  UPSERT_BUS_CODE_HEADER_SIZE: 13,
  DELETE_BUS_CODE_FRAME_SIZE: 2,
  SEND_BUS_CODE_FRAME_SIZE: 3,
  BUS_SEND_RAW_HEADER_SIZE: 7,
  UPSERT_BUS_RULE_HEADER_SIZE: 11,
  DELETE_BUS_RULE_FRAME_SIZE: 2,
  OTA_BEGIN_FRAME_SIZE: 37,
  OTA_CHUNK_HEADER_SIZE: 7,
  OTA_FINISH_FRAME_SIZE: 1,
  OTA_ABORT_FRAME_SIZE: 1,
} as const;

export const GENERATED_PROTOCOL_SENTINELS = {
  DEFAULT_TIMER_DISABLED: -1,
  RULE_TARGET_VALUE_BOOLEAN: -1,
  RULE_TRIGGER_DOUBLE_CLICK: -1,
  EFFECT_PEAK_CURRENT: 255,
} as const;

export const GENERATED_PROTOCOL_BOUNDS = {
  MAX_SEGMENTS: 48,
  LOCAL_GPIO_MIN: 0,
  LOCAL_GPIO_MAX: 39,
  VIRTUAL_PIN_MIN: 40,
  VIRTUAL_PIN_MAX: 127,
  TOTAL_PIN_SLOTS: 128,
  MAX_AUX_NODES: 16,
  MAX_AUX_NODE_PIN_CAPACITY: 32,
  AUX_CHIP_MAX: 5,
  AUX_NODE_NAME_MAX_BYTES: 31,
  MAX_HW_MODULES: 8,
  MAX_SHIFT_REG_CHIPS: 4,
  MAX_BATCH_ACTIONS: 255,
  MAX_LEGACY_RULE_ACTIONS_PER_SIDE: 4,
  MAX_RULE_ACTIONS_PER_SIDE: 12,
  MAX_ANALOG_RANGE_RULES: 6,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE: 6,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS: 6,
  MAX_RULE_CONDITIONS_PER_ACTION: 4,
  MAX_RULE_EVENT_WINDOW_SEC: 3600,
  MAX_RULE_DELAY_SEC: 60,
  MIN_HOLD_REPEAT_INTERVAL_MS: 100,
  MAX_HOLD_REPEAT_INTERVAL_MS: 30000,
  DEFAULT_HOLD_REPEAT_INTERVAL_MS: 700,
  MIN_PWM_RESOLUTION: 8,
  MAX_PWM_RESOLUTION: 12,
  DEFAULT_PWM_RESOLUTION: 8,
  MIN_PWM_FREQUENCY: 100,
  MAX_PWM_FREQUENCY: 40000,
  DEFAULT_PWM_FREQUENCY: 5000,
  MAX_ANALOG_OUTPUT_VALUE: 4095,
  MIN_ADC_RESOLUTION: 8,
  MAX_ADC_RESOLUTION: 12,
  DEFAULT_ADC_RESOLUTION: 12,
  MIN_ADC_SAMPLE_INTERVAL_MS: 50,
  MAX_ADC_SAMPLE_INTERVAL_MS: 60000,
  DEFAULT_ADC_SAMPLE_INTERVAL_MS: 500,
  MIN_ADC_DELTA_THRESHOLD: 1,
  DEFAULT_ADC_DELTA_THRESHOLD: 40,
  MAX_ANALOG_INPUT_VALUE: 4095,
  MAX_LIGHTING_EFFECT_PINS: 16,
  MIN_EFFECT_INTERVAL_MS: 100,
  MAX_EFFECT_INTERVAL_MS: 30000,
  DEFAULT_EFFECT_INTERVAL_MS: 1000,
  MAX_EFFECT_REPEAT_COUNT: 250,
  MAX_EFFECT_DURATION_SEC: 3600,
  MAX_BUSES: 6,
  MAX_BUS_CODES: 32,
  MAX_BUS_RULES: 32,
  MAX_BUS_FRAME_BYTES: 256,
  MAX_OTA_CHUNK_BYTES: 4096,
} as const;

export const GENERATED_AUX_CHIP_CODES = {
  unknown: 0,
  esp8266_01: 1,
  esp8266_12: 2,
  esp32: 3,
  esp32_c3: 4,
  esp32_s3: 5,
} as const;

export const GENERATED_RULE_CONDITION_OPS = {
  is_on: 0,
  is_off: 1,
  gt: 2,
  gte: 3,
  lt: 4,
  lte: 5,
  eq: 6,
  between: 7,
  outside: 8,
  input_event_within: 9,
} as const;

export const GENERATED_RULE_ACTION_TYPES = {
  immediate: 0,
  after_delay: 1,
  for_duration: 2,
} as const;

export const GENERATED_RULE_ANALOG_MODES = {
  set: 0,
  step: 1,
  power: 2,
  effect: 3,
} as const;

export const GENERATED_RULE_ANALOG_STEP_UNITS = {
  percent: 0,
  raw: 1,
} as const;

export const GENERATED_LIGHTING_EFFECT_TYPES = {
  blink: 0,
  fade: 1,
} as const;

export const GENERATED_LIGHTING_EFFECT_END_BEHAVIORS = {
  restore: 0,
  off: 1,
  on: 2,
} as const;
