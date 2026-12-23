// AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.
// Source: protocol/binary-protocol.schema.json
// Generator: node scripts/generate-binary-protocol.mjs

#ifndef ACHAEMENID_BINARY_PROTOCOL_GENERATED_H
#define ACHAEMENID_BINARY_PROTOCOL_GENERATED_H

#include <cstddef>
#include <cstdint>

namespace uniuno {
namespace binary_protocol {

constexpr uint16_t SCHEMA_VERSION = 1;

// Binary Frame Opcodes
constexpr uint8_t OPCODE_TOGGLE_PIN = 0x01;
constexpr uint8_t OPCODE_ADD_SEGMENT = 0x02;
constexpr uint8_t OPCODE_DELETE_SEGMENT = 0x03;
constexpr uint8_t OPCODE_DASHBOARD_PRESENCE = 0x04;
constexpr uint8_t OPCODE_UPDATE_RULE = 0x05;
constexpr uint8_t OPCODE_AUTOMATION_TOGGLE = 0x06;
constexpr uint8_t OPCODE_BATCH_PINS = 0x08;
constexpr uint8_t OPCODE_SYNC_REQUEST = 0x09;
constexpr uint8_t OPCODE_SET_ANALOG_OUTPUT = 0x0A;
constexpr uint8_t OPCODE_UPDATE_RULE_ANALOG = 0x0B;
constexpr uint8_t OPCODE_UPDATE_ANALOG_INPUT_CONFIG = 0x0C;
constexpr uint8_t OPCODE_READ_ANALOG_INPUT = 0x0D;
constexpr uint8_t OPCODE_UPDATE_ANALOG_RANGE_RULES = 0x0E;
constexpr uint8_t OPCODE_UPSERT_AUX_NODE = 0x0F;
constexpr uint8_t OPCODE_DELETE_AUX_NODE = 0x10;
constexpr uint8_t OPCODE_ADD_VIRTUAL_SEGMENT = 0x11;
constexpr uint8_t OPCODE_UPDATE_RULE_CONDITIONAL = 0x12;
constexpr uint8_t OPCODE_UPDATE_ANALOG_RANGE_RULES_CONDITIONAL = 0x13;
constexpr uint8_t OPCODE_UPDATE_ANALOG_RANGE_RULES_V3 = 0x14;
constexpr uint8_t OPCODE_LIGHTING_EFFECT = 0x15;
constexpr uint8_t OPCODE_UPSERT_BUS = 0x16;
constexpr uint8_t OPCODE_DELETE_BUS = 0x17;
constexpr uint8_t OPCODE_UPSERT_BUS_CODE = 0x18;
constexpr uint8_t OPCODE_DELETE_BUS_CODE = 0x19;
constexpr uint8_t OPCODE_SEND_BUS_CODE = 0x1A;
constexpr uint8_t OPCODE_BUS_SEND_RAW = 0x1B;
constexpr uint8_t OPCODE_UPSERT_BUS_RULE = 0x1C;
constexpr uint8_t OPCODE_DELETE_BUS_RULE = 0x1D;
constexpr uint8_t OPCODE_OTA_BEGIN = 0x1E;
constexpr uint8_t OPCODE_OTA_CHUNK = 0x1F;
constexpr uint8_t OPCODE_OTA_FINISH = 0x20;
constexpr uint8_t OPCODE_OTA_ABORT = 0x21;
constexpr uint8_t OPCODE_V2_PIN_SET = 0x80;
constexpr uint8_t OPCODE_V2_PIN_SET_TIMED = 0x81;
constexpr uint8_t OPCODE_V2_PWM_SET = 0x82;
constexpr uint8_t OPCODE_V2_BATCH_SET = 0x83;
constexpr uint8_t OPCODE_V2_SYNC_REQ = 0x84;
constexpr uint8_t OPCODE_V2_PRESENCE_ON = 0x85;
constexpr uint8_t OPCODE_V2_PRESENCE_OFF = 0x86;
constexpr uint8_t OPCODE_V2_ADC_READ = 0x87;
constexpr uint8_t OPCODE_V2_ADC_CFG = 0x88;
constexpr uint8_t OPCODE_V2_SEG_UPSERT = 0x89;
constexpr uint8_t OPCODE_V2_SEG_DEL = 0x8A;
constexpr uint8_t OPCODE_V2_FX_CTRL = 0x8B;
constexpr uint8_t OPCODE_V2_RULE_UPDATE = 0x8C;
constexpr uint8_t OPCODE_V2_PING = 0x8D;
constexpr uint8_t OPCODE_V2_PIN_STATE = 0x90;
constexpr uint8_t OPCODE_V2_CMD_ACK = 0x91;
constexpr uint8_t OPCODE_V2_FX_STATUS = 0x92;
constexpr uint8_t OPCODE_V2_AUX_ACK = 0x93;
constexpr uint8_t OPCODE_V2_STATE_SYNC = 0x94;
constexpr uint8_t OPCODE_V2_IR_LEARNED = 0x95;
constexpr uint8_t OPCODE_V2_PONG = 0x96;

// State & Bitmask Flags
constexpr uint8_t PIN_STATE_LOW = 0x00;
constexpr uint8_t PIN_STATE_HIGH = 0x01;
constexpr uint8_t AUX_NODE_DELETE_CASCADE_FLAG = 0x01;
constexpr uint8_t LIGHTING_EFFECT_CMD_STOP = 0x00;
constexpr uint8_t LIGHTING_EFFECT_CMD_START = 0x01;
constexpr uint8_t RULE_CONDITION_COUNT_MASK = 0x0F;
constexpr uint8_t RULE_CONDITION_LOGIC_AND_MASK = 0x00;
constexpr uint8_t RULE_CONDITION_LOGIC_OR_MASK = 0x10;
constexpr uint8_t ANALOG_RANGE_FLAG_ENABLED = 0x01;
constexpr uint8_t ANALOG_RANGE_FLAG_HAS_PROPORTIONAL = 0x02;
constexpr uint8_t ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT = 0x04;
constexpr uint8_t BUS_FLAG_ENABLED = 0x01;
constexpr uint8_t BUS_DELETE_CASCADE_FLAG = 0x01;
constexpr uint8_t BUS_CODE_FLAG_ENABLED = 0x01;
constexpr uint8_t V2_PIN_MASK = 0x7F;
constexpr uint8_t V2_STATE_BIT = 0x80;
constexpr uint8_t V2_TIMER_BIT = 0x80;
constexpr uint8_t V2_VIRT_BIT = 0x80;
constexpr uint8_t V2_ACK_OK_BIT = 0x80;
constexpr uint8_t V2_DEL_BY_ID_SENTINEL = 0xFF;
constexpr uint8_t V2_STATE_FLAG_HAS_VAL = 0x10;
constexpr uint8_t V2_SYNC_SEG_STATE_BIT = 0x80;
constexpr uint8_t V2_SYNC_SEG_HAS_VAL_BIT = 0x40;
constexpr uint8_t V2_SYNC_SEG_HAS_TMR_BIT = 0x20;
constexpr uint8_t V2_SYNC_SEG_HAS_VIRT_BIT = 0x10;
constexpr uint8_t V2_SYNC_NODE_ONLINE_BIT = 0x80;
constexpr uint8_t V2_AUX_ACK_DELETE_BIT = 0x80;
constexpr uint8_t V2_AUX_ACK_OK_BIT = 0x40;
constexpr uint8_t V2_FX_ACTIVE_BIT = 0x80;
constexpr uint8_t V2_FX_FADE_BIT = 0x40;

// Frame, Record, Header & Trailer Sizes (bytes)
constexpr size_t PIN_COMMAND_BUFFER_SIZE = 7;
constexpr size_t AUTOMATION_PIN_MIN_SIZE = 3;
constexpr size_t PRESENCE_FRAME_SIZE = 2;
constexpr size_t SYNC_REQUEST_FRAME_SIZE = 1;
constexpr size_t ANALOG_COMMAND_COMPACT_SIZE = 4;
constexpr size_t ANALOG_COMMAND_BUFFER_SIZE = 8;
constexpr size_t ADD_SEGMENT_HEADER_SIZE = 3;
constexpr size_t ADD_SEGMENT_MIN_FRAME_SIZE = 6;
constexpr size_t ADD_VIRTUAL_SEGMENT_HEADER_SIZE = 5;
constexpr size_t ADD_VIRTUAL_SEGMENT_MIN_FRAME_SIZE = 8;
constexpr size_t DELETE_SEGMENT_MIN_FRAME_SIZE = 2;
constexpr size_t ANALOG_SEGMENT_EXT_SIZE = 5;
constexpr size_t ANALOG_INPUT_SEGMENT_EXT_SIZE = 9;
constexpr size_t ANALOG_INPUT_CONFIG_BASE_SIZE = 10;
constexpr size_t ANALOG_INPUT_CONFIG_WITH_RES_SIZE = 11;
constexpr size_t READ_ANALOG_INPUT_BUFFER_SIZE = 2;
constexpr size_t UPSERT_AUX_NODE_HEADER_SIZE = 10;
constexpr size_t DELETE_AUX_NODE_MIN_SIZE = 2;
constexpr size_t DELETE_AUX_NODE_BASE_SIZE = 3;
constexpr size_t DELETE_AUX_NODE_WITH_MAC_SIZE = 9;
constexpr size_t ANALOG_RANGE_HEADER_SIZE = 3;
constexpr size_t ANALOG_RANGE_RECORD_SIZE = 12;
constexpr size_t ANALOG_RANGE_V3_RECORD_HEADER_SIZE = 10;
constexpr size_t ANALOG_RANGE_ACTION_SIZE = 5;
constexpr size_t ANALOG_RANGE_PROPORTIONAL_ACTION_SIZE = 6;
constexpr size_t BATCH_HEADER_SIZE = 2;
constexpr size_t BATCH_ACTION_SIZE = 6;
constexpr size_t BATCH_COMPACT_WS_ACTION_SIZE = 2;
constexpr size_t RULE_FRAME_MIN_SIZE = 4;
constexpr size_t RULE_ACTION_SIZE = 11;
constexpr size_t RULE_ANALOG_ACTION_SIZE = 13;
constexpr size_t RULE_CONDITIONAL_ACTION_BASE_SIZE = 14;
constexpr size_t RULE_CONDITION_SIZE = 6;
constexpr size_t RULE_EFFECT_TRAILER_SIZE = 6;
constexpr size_t LIGHTING_EFFECT_STOP_HEADER_SIZE = 4;
constexpr size_t LIGHTING_EFFECT_START_HEADER_SIZE = 12;
constexpr size_t UPSERT_BUS_FRAME_SIZE = 12;
constexpr size_t DELETE_BUS_FRAME_SIZE = 3;
constexpr size_t UPSERT_BUS_CODE_HEADER_SIZE = 13;
constexpr size_t DELETE_BUS_CODE_FRAME_SIZE = 2;
constexpr size_t SEND_BUS_CODE_FRAME_SIZE = 3;
constexpr size_t BUS_SEND_RAW_HEADER_SIZE = 7;
constexpr size_t UPSERT_BUS_RULE_HEADER_SIZE = 11;
constexpr size_t DELETE_BUS_RULE_FRAME_SIZE = 2;
constexpr size_t OTA_BEGIN_FRAME_SIZE = 37;
constexpr size_t OTA_CHUNK_HEADER_SIZE = 7;
constexpr size_t OTA_FINISH_FRAME_SIZE = 1;
constexpr size_t OTA_ABORT_FRAME_SIZE = 1;
constexpr size_t V2_PIN_SET_SIZE = 2;
constexpr size_t V2_PIN_SET_TIMED_SIZE = 4;
constexpr size_t V2_PWM_SET_BASE_SIZE = 4;
constexpr size_t V2_PWM_SET_TIMED_SIZE = 6;
constexpr size_t V2_BATCH_HEADER_SIZE = 2;
constexpr size_t V2_BATCH_ITEM_SIZE = 1;
constexpr size_t V2_BATCH_TIMED_ITEM_SIZE = 3;
constexpr size_t V2_SYNC_REQ_SIZE = 1;
constexpr size_t V2_PRESENCE_SIZE = 1;
constexpr size_t V2_PING_SIZE = 1;
constexpr size_t V2_PONG_SIZE = 1;
constexpr size_t V2_ADC_READ_SIZE = 2;
constexpr size_t V2_SEG_UPSERT_HEADER_SIZE = 3;
constexpr size_t V2_SEG_DEL_PIN_SIZE = 2;
constexpr size_t V2_RULE_ACTION_BASE_SIZE = 8;
constexpr size_t V2_PIN_STATE_BASE_SIZE = 3;
constexpr size_t V2_PIN_STATE_ANALOG_SIZE = 5;
constexpr size_t V2_CMD_ACK_BASE_SIZE = 3;
constexpr size_t V2_CMD_ACK_ANALOG_SIZE = 5;
constexpr size_t V2_FX_STATUS_SIZE = 3;
constexpr size_t V2_AUX_ACK_DELETE_SIZE = 2;
constexpr size_t V2_AUX_ACK_UPSERT_SIZE = 10;
constexpr size_t V2_STATE_SYNC_HEADER_SIZE = 3;
constexpr size_t V2_STATE_SYNC_NODE_SIZE = 9;
constexpr size_t V2_IR_LEARNED_HEADER_SIZE = 5;

// Sentinels
constexpr int32_t DEFAULT_TIMER_DISABLED = -1;
constexpr int16_t RULE_TARGET_VALUE_BOOLEAN = -1;
constexpr int RULE_TRIGGER_DOUBLE_CLICK = -1;
constexpr uint8_t EFFECT_PEAK_CURRENT = 255;

// Hardware & Protocol Bounds
constexpr int MAX_SEGMENTS = 48;
constexpr int LOCAL_GPIO_MIN = 0;
constexpr int LOCAL_GPIO_MAX = 39;
constexpr int VIRTUAL_PIN_MIN = 40;
constexpr int VIRTUAL_PIN_MAX = 127;
constexpr int TOTAL_PIN_SLOTS = 128;
constexpr int MAX_AUX_NODES = 16;
constexpr uint8_t MAX_AUX_NODE_PIN_CAPACITY = 32;
constexpr uint8_t AUX_CHIP_MAX = 5;
constexpr uint8_t AUX_NODE_NAME_MAX_BYTES = 31;
constexpr int MAX_HW_MODULES = 8;
constexpr uint8_t MAX_SHIFT_REG_CHIPS = 4;
constexpr uint8_t MAX_BATCH_ACTIONS = 255;
constexpr uint8_t MAX_LEGACY_RULE_ACTIONS_PER_SIDE = 4;
constexpr uint8_t MAX_RULE_ACTIONS_PER_SIDE = 12;
constexpr uint8_t MAX_ANALOG_RANGE_RULES = 6;
constexpr uint8_t MAX_ANALOG_RANGE_ACTIONS_PER_EDGE = 6;
constexpr uint8_t MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS = 6;
constexpr uint8_t MAX_RULE_CONDITIONS_PER_ACTION = 4;
constexpr uint16_t MAX_RULE_EVENT_WINDOW_SEC = 3600;
constexpr uint8_t MAX_RULE_DELAY_SEC = 60;
constexpr uint8_t MIN_HOLD_REPEAT_INTERVAL_MS = 100;
constexpr uint16_t MAX_HOLD_REPEAT_INTERVAL_MS = 30000;
constexpr uint16_t DEFAULT_HOLD_REPEAT_INTERVAL_MS = 700;
constexpr uint8_t MIN_PWM_RESOLUTION = 8;
constexpr uint8_t MAX_PWM_RESOLUTION = 12;
constexpr uint8_t DEFAULT_PWM_RESOLUTION = 8;
constexpr uint8_t MIN_PWM_FREQUENCY = 100;
constexpr uint16_t MAX_PWM_FREQUENCY = 40000;
constexpr uint16_t DEFAULT_PWM_FREQUENCY = 5000;
constexpr uint16_t MAX_ANALOG_OUTPUT_VALUE = 4095;
constexpr uint8_t MIN_ADC_RESOLUTION = 8;
constexpr uint8_t MAX_ADC_RESOLUTION = 12;
constexpr uint8_t DEFAULT_ADC_RESOLUTION = 12;
constexpr uint8_t MIN_ADC_SAMPLE_INTERVAL_MS = 50;
constexpr uint16_t MAX_ADC_SAMPLE_INTERVAL_MS = 60000;
constexpr uint16_t DEFAULT_ADC_SAMPLE_INTERVAL_MS = 500;
constexpr uint8_t MIN_ADC_DELTA_THRESHOLD = 1;
constexpr uint8_t DEFAULT_ADC_DELTA_THRESHOLD = 40;
constexpr uint16_t MAX_ANALOG_INPUT_VALUE = 4095;
constexpr uint8_t MAX_LIGHTING_EFFECT_PINS = 16;
constexpr uint8_t MIN_EFFECT_INTERVAL_MS = 100;
constexpr uint16_t MAX_EFFECT_INTERVAL_MS = 30000;
constexpr uint16_t DEFAULT_EFFECT_INTERVAL_MS = 1000;
constexpr uint8_t MAX_EFFECT_REPEAT_COUNT = 250;
constexpr uint16_t MAX_EFFECT_DURATION_SEC = 3600;
constexpr uint8_t MAX_BUSES = 6;
constexpr uint8_t MAX_BUS_CODES = 32;
constexpr uint8_t MAX_BUS_RULES = 32;
constexpr uint16_t MAX_BUS_FRAME_BYTES = 256;
constexpr uint16_t MAX_OTA_CHUNK_BYTES = 4096;

} // namespace binary_protocol
} // namespace uniuno

#endif // ACHAEMENID_BINARY_PROTOCOL_GENERATED_H
