#include "StateParsers.h"
#include <AchaemenidBinaryProtocol.generated.h>
#include <AppEvents.h>
#include <Utilities/logging.h>
#include <Optimization/CompilerTraits.h>

namespace uniuno {

// Helper for little-endian reading without risking unaligned access
FORCE_INLINE static int32_t readInt32LE(const uint8_t* buf, size_t offset) {
  uint32_t val = static_cast<uint32_t>(buf[offset]) | (static_cast<uint32_t>(buf[offset + 1]) << 8) |
                 (static_cast<uint32_t>(buf[offset + 2]) << 16) | (static_cast<uint32_t>(buf[offset + 3]) << 24);
  return static_cast<int32_t>(val);
}

FORCE_INLINE static uint16_t readUint16LE(const uint8_t* buf, size_t offset) {
  return static_cast<uint16_t>(buf[offset]) | (static_cast<uint16_t>(buf[offset + 1]) << 8);
}

bool StateParsers::canHandle(uint8_t cmdType) const {
  return cmdType == binary_protocol::OPCODE_TOGGLE_PIN || cmdType == binary_protocol::OPCODE_AUTOMATION_TOGGLE ||
         cmdType == binary_protocol::OPCODE_BATCH_PINS || cmdType == binary_protocol::OPCODE_SYNC_REQUEST ||
         cmdType == binary_protocol::OPCODE_SET_ANALOG_OUTPUT || cmdType == binary_protocol::OPCODE_READ_ANALOG_INPUT ||
         cmdType == binary_protocol::OPCODE_LIGHTING_EFFECT;
}

void StateParsers::handle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (len == 0) return;
  switch (payload[0]) {
  case binary_protocol::OPCODE_TOGGLE_PIN:
    parseTogglePin(payload, len, dispatcher);
    break;
  case binary_protocol::OPCODE_AUTOMATION_TOGGLE:
    parseAutomationToggle(payload, len, dispatcher);
    break;
  case binary_protocol::OPCODE_BATCH_PINS:
    parseBatchToggle(payload, len, dispatcher);
    break;
  case binary_protocol::OPCODE_SYNC_REQUEST:
    parseSyncState(payload, len, dispatcher);
    break;
  case binary_protocol::OPCODE_SET_ANALOG_OUTPUT:
    parseSetAnalogOutput(payload, len, dispatcher);
    break;
  case binary_protocol::OPCODE_READ_ANALOG_INPUT:
    parseReadAnalogInput(payload, len, dispatcher);
    break;
  case binary_protocol::OPCODE_LIGHTING_EFFECT:
    parseLightingEffect(payload, len, dispatcher);
    break;
  default:
    break;
  }
}

HOT_PATH void StateParsers::parseTogglePin(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (LIKELY(len >= binary_protocol::PIN_COMMAND_BUFFER_SIZE)) {
    int pinNum = payload[1];
    bool value = (payload[2] == binary_protocol::PIN_STATE_HIGH);
    int timer = readInt32LE(payload, 3);

    PinStateChangeRequestEvent evt{pinNum, value, timer, PinStateChangeOrigin::DashboardCommand};
    dispatcher->dispatch(evt);
#if ACHAEMENID_LOG_HOT_COMMANDS
    INFOF(FMT_COMPILE("[MQTT Handler] Binary Toggle: pin={:d} state={} timer={:d}"), pinNum, value ? "ON" : "OFF",
          timer);
#endif
  }
}

HOT_PATH void StateParsers::parseAutomationToggle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (LIKELY(len >= binary_protocol::AUTOMATION_PIN_MIN_SIZE)) {
    int pinNum = payload[1];
    bool value = (payload[2] == binary_protocol::PIN_STATE_HIGH);

    PinStateChangeRequestEvent evt{pinNum, value, 0, PinStateChangeOrigin::Automation};
    dispatcher->dispatch(evt);
#if ACHAEMENID_LOG_HOT_COMMANDS
    INFOF(FMT_COMPILE("[MQTT Handler] Automation Triggered! Binary Toggle: pin={:d} state={}"), pinNum,
          value ? "ON" : "OFF");
#endif
  }
}

HOT_PATH void StateParsers::parseBatchToggle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (LIKELY(len >= binary_protocol::BATCH_HEADER_SIZE)) {
    uint8_t count = payload[1];
    size_t offset = binary_protocol::BATCH_HEADER_SIZE;
    for (int i = 0; i < count && offset + binary_protocol::BATCH_ACTION_SIZE <= len; i++) {
      int pinNum = payload[offset];
      bool value = (payload[offset + 1] == binary_protocol::PIN_STATE_HIGH);
      int timer = readInt32LE(payload, offset + 2);

      PinStateChangeRequestEvent evt{pinNum, value, timer, PinStateChangeOrigin::DashboardCommand};
      dispatcher->dispatch(evt);
#if ACHAEMENID_LOG_HOT_COMMANDS
      INFOF(FMT_COMPILE("[MQTT Handler] Batch Toggle: pin={:d} state={} timer={:d}"), pinNum, value ? "ON" : "OFF",
            timer);
#endif

      offset += binary_protocol::BATCH_ACTION_SIZE;
    }
  }
}

HOT_PATH void StateParsers::parseSyncState(const uint8_t* /*payload*/, size_t /*len*/, IEventDispatcher* dispatcher) {
  StateSyncRequestEvent evt{};
  dispatcher->dispatch(evt);
#if ACHAEMENID_LOG_HOT_COMMANDS
  INFO("[MQTT Handler] Received State Sync Request (0x09)");
#endif
}

/**
 * @brief Parse binary SET_ANALOG_OUTPUT (0x0A) command frame.
 * Full frame (8 bytes):    [0x0A][pin:u8][value:u16LE][timer:i32LE]
 * Compact frame (4 bytes): [0x0A][pin:u8][value:u16LE] (timer defaults to -1)
 */
HOT_PATH void StateParsers::parseSetAnalogOutput(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (LIKELY(len >= binary_protocol::ANALOG_COMMAND_COMPACT_SIZE)) {
    const int pinNum = payload[1];
    const uint16_t rawValue = readUint16LE(payload, 2);
    const int32_t timer = (len >= binary_protocol::ANALOG_COMMAND_BUFFER_SIZE)
                              ? readInt32LE(payload, binary_protocol::ANALOG_COMMAND_COMPACT_SIZE)
                              : binary_protocol::DEFAULT_TIMER_DISABLED;

    PinStateChangeRequestEvent evt =
        PinStateChangeRequestEvent::analog(pinNum, rawValue, timer, PinStateChangeOrigin::DashboardCommand);
    dispatcher->dispatch(evt);
#if ACHAEMENID_LOG_HOT_COMMANDS
    INFOF(FMT_COMPILE("[MQTT Handler] Binary Analog Output (0x0A): pin={:d} value={:d} timer={:d}"), pinNum,
          static_cast<unsigned int>(rawValue), static_cast<long>(timer));
#endif
  }
}

/**
 * @brief Parse binary READ_ANALOG_INPUT (0x0D) on-demand sample command.
 * Frame (2 bytes): [0x0D][pin:u8]
 */
HOT_PATH void StateParsers::parseReadAnalogInput(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (LIKELY(len >= binary_protocol::READ_ANALOG_INPUT_BUFFER_SIZE)) {
    const int pinNum = payload[1];
    if (UNLIKELY(!isValidManagedPin(pinNum))) {
      WARNINGF(FMT_COMPILE("[MQTT Handler] Rejected READ_ANALOG_INPUT (0x0D): invalid pin {:d}"), pinNum);
      return;
    }
    AnalogInputReadRequestEvent evt{pinNum};
    dispatcher->dispatch(evt);
    INFOF(FMT_COMPILE("[MQTT Handler] Binary Read Analog Input (0x0D): pin={:d}"), pinNum);
  }
}

/**
 * @brief Parse binary LIGHTING_EFFECT (0x15) command frame for autonomous ESP32 effects.
 * Stop  (>= 4B): [0x15][0x00][endBehavior:u8][pinCount:u8][pins...] (pinCount=0 stops all)
 * Start (>= 12B): [0x15][0x01][fxType:u8][intervalMs:u16LE][repeatCount:u8][durationSec:u16LE]
 *                 [minPct:u8][maxPct:u8][endBehavior:u8][pinCount:u8][pins...]
 */
HOT_PATH void StateParsers::parseLightingEffect(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  parseLightingEffectFrame(payload, len, dispatcher);
}

HOT_PATH void StateParsers::parseLightingEffectFrame(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (UNLIKELY(payload == nullptr || dispatcher == nullptr ||
               len < binary_protocol::LIGHTING_EFFECT_STOP_HEADER_SIZE)) {
    return;
  }

  const uint8_t cmd = payload[1];
  LightingEffectCommandEvent evt{};

  if (cmd == binary_protocol::LIGHTING_EFFECT_CMD_STOP) {
    const uint8_t rawEnd = payload[2];
    const uint8_t rawCount = payload[3];
    if (rawEnd > LIGHT_EFFECT_END_ON || rawCount > LightingEffectCommandEvent::MAX_PINS ||
        len < (binary_protocol::LIGHTING_EFFECT_STOP_HEADER_SIZE + static_cast<size_t>(rawCount))) {
      WARNINGF(FMT_COMPILE("[MQTT Handler] Rejected LIGHTING_EFFECT stop frame (len={:d})"),
               static_cast<unsigned int>(len));
      return;
    }
    evt.isStart = false;
    evt.applyEndBehavior = true;
    evt.endBehavior = static_cast<LightingEffectEndBehavior>(rawEnd);
    evt.pinCount = rawCount;
    for (uint8_t i = 0; i < rawCount; ++i) {
      if (!isValidManagedPin(payload[binary_protocol::LIGHTING_EFFECT_STOP_HEADER_SIZE + i])) return;
      evt.pins[i] = payload[binary_protocol::LIGHTING_EFFECT_STOP_HEADER_SIZE + i];
    }
    dispatcher->dispatch(evt);
    return;
  }

  if (cmd == binary_protocol::LIGHTING_EFFECT_CMD_START && len >= binary_protocol::LIGHTING_EFFECT_START_HEADER_SIZE) {
    const uint8_t rawType = payload[2];
    const uint16_t intervalMs = readUint16LE(payload, 3);
    const uint8_t repeatCount = payload[5];
    const uint16_t durationSec = readUint16LE(payload, 6);
    const uint8_t minPct = payload[8];
    const uint8_t maxPct = payload[9];
    const uint8_t rawEnd = payload[10];
    const uint8_t rawCount = payload[11];

    if (rawType > LIGHT_EFFECT_FADE || intervalMs < MIN_EFFECT_INTERVAL_MS || intervalMs > MAX_EFFECT_INTERVAL_MS ||
        repeatCount > MAX_EFFECT_REPEAT_COUNT || durationSec > MAX_EFFECT_DURATION_SEC || minPct > 100 ||
        (maxPct > 100 && maxPct != EFFECT_PEAK_CURRENT) || (maxPct != EFFECT_PEAK_CURRENT && minPct > maxPct) ||
        rawEnd > LIGHT_EFFECT_END_ON || rawCount == 0 || rawCount > LightingEffectCommandEvent::MAX_PINS ||
        len < (binary_protocol::LIGHTING_EFFECT_START_HEADER_SIZE + static_cast<size_t>(rawCount))) {
      WARNINGF(FMT_COMPILE("[MQTT Handler] Rejected LIGHTING_EFFECT start frame (len={:d})"),
               static_cast<unsigned int>(len));
      return;
    }

    evt.isStart = true;
    evt.applyEndBehavior = true;
    evt.effectType = static_cast<LightingEffectType>(rawType);
    evt.intervalMs = intervalMs;
    evt.repeatCount = repeatCount;
    evt.durationSec = durationSec;
    evt.minPercent = minPct;
    evt.maxPercent = maxPct;
    evt.endBehavior = static_cast<LightingEffectEndBehavior>(rawEnd);
    evt.pinCount = rawCount;
    for (uint8_t i = 0; i < rawCount; ++i) {
      if (!isValidManagedPin(payload[binary_protocol::LIGHTING_EFFECT_START_HEADER_SIZE + i])) return;
      evt.pins[i] = payload[binary_protocol::LIGHTING_EFFECT_START_HEADER_SIZE + i];
    }
    dispatcher->dispatch(evt);
  }
}

} // namespace uniuno
