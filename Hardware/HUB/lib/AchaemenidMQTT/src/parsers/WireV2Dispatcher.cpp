#include "WireV2Dispatcher.h"
#include "StateParsers.h"
#include <AchaemenidBinaryProtocol.generated.h>
#include <AchaemenidConfigProtocol.h>
#include <AppEvents.h>
#include <Optimization/StaticString.h>
#include <Utilities/logging.h>
#include <WireV2Codec.h>

#ifdef ESP32
#include <esp_attr.h>
#define WIRE_V2_IRAM IRAM_ATTR
#else
#define WIRE_V2_IRAM
#endif

namespace uniuno {

static HotPinCommandFn s_hotPinHandler = nullptr;

void setHotPinCommandHandler(HotPinCommandFn fn) noexcept {
  s_hotPinHandler = fn;
}

namespace {

const char* segmentTypeCodeToStr(uint8_t typeCode) noexcept {
  switch (typeCode) {
  case 1:
    return "input";
  case 2:
    return "analog_output";
  case 3:
    return "analog_input";
  case 0:
  default:
    return "gpio_toggle";
  }
}

void parseV2SegUpsert(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (UNLIKELY(len < binary_protocol::V2_SEG_UPSERT_HEADER_SIZE)) return;

  const uint8_t b1 = payload[1];
  const bool isVirt = (b1 & binary_protocol::V2_VIRT_BIT) != 0U;
  const int pinNum = static_cast<int>(b1 & binary_protocol::V2_PIN_MASK);

  const uint8_t b2 = payload[2];
  const uint8_t typeCode = static_cast<uint8_t>((b2 >> 6) & 0x03U);
  const size_t idLen = static_cast<size_t>(b2 & 0x3FU);
  size_t offset = binary_protocol::V2_SEG_UPSERT_HEADER_SIZE;
  if (UNLIKELY(idLen == 0U || idLen > 31U || offset + idLen > len)) return;

  StaticString<32> idStr;
  for (size_t i = 0; i < idLen; ++i) {
    idStr += static_cast<char>(payload[offset++]);
  }

  uint8_t nodeId = AUX_NODE_ID_LOCAL;
  uint8_t remotePin = REMOTE_PIN_UNSET;
  if (isVirt) {
    if (UNLIKELY(offset + 2U > len)) return;
    nodeId = payload[offset++];
    remotePin = payload[offset++];
    if (!isVirtualPin(pinNum) || !isValidAuxNodeId(nodeId) || !isValidAuxRemotePin(remotePin)) return;
  }

  uint8_t pwmRes = DEFAULT_PWM_RESOLUTION;
  uint16_t pwmFreq = DEFAULT_PWM_FREQUENCY;
  uint16_t initVal = 0;
  uint8_t adcRes = DEFAULT_ADC_RESOLUTION;
  uint16_t adcSint = DEFAULT_ADC_SAMPLE_INTERVAL_MS;
  uint16_t adcDelta = DEFAULT_ADC_DELTA_THRESHOLD;
  uint16_t adcAth = 0;
  uint16_t adcAtl = 0;

  if (typeCode == 2U) {
    if (offset < len) {
      const uint8_t r = payload[offset++];
      if (r >= MIN_PWM_RESOLUTION && r <= MAX_PWM_RESOLUTION) pwmRes = r;
    }
    if (offset + 2U <= len) {
      const uint16_t f = wire_v2::readU16LE(payload + offset);
      offset += 2U;
      if (f >= MIN_PWM_FREQUENCY && f <= MAX_PWM_FREQUENCY) pwmFreq = f;
    }
    if (offset + 2U <= len) {
      const uint16_t v = wire_v2::readU16LE(payload + offset);
      initVal = v > MAX_ANALOG_OUTPUT_VALUE ? MAX_ANALOG_OUTPUT_VALUE : v;
    }
  } else if (typeCode == 3U) {
    if (offset < len) {
      const uint8_t r = payload[offset++];
      if (r >= MIN_ADC_RESOLUTION && r <= MAX_ADC_RESOLUTION) adcRes = r;
    }
    const uint16_t maxAdcVal = static_cast<uint16_t>((1UL << adcRes) - 1UL);
    if (offset + 2U <= len) {
      const uint16_t s = wire_v2::readU16LE(payload + offset);
      offset += 2U;
      adcSint = s < MIN_ADC_SAMPLE_INTERVAL_MS ? MIN_ADC_SAMPLE_INTERVAL_MS
                                               : (s > MAX_ADC_SAMPLE_INTERVAL_MS ? MAX_ADC_SAMPLE_INTERVAL_MS : s);
    }
    if (offset + 2U <= len) {
      const uint16_t d = wire_v2::readU16LE(payload + offset);
      offset += 2U;
      adcDelta = d < MIN_ADC_DELTA_THRESHOLD ? MIN_ADC_DELTA_THRESHOLD : (d > maxAdcVal ? maxAdcVal : d);
    } else if (adcDelta > maxAdcVal) {
      adcDelta = maxAdcVal;
    }
    if (offset + 2U <= len) {
      const uint16_t ah = wire_v2::readU16LE(payload + offset);
      offset += 2U;
      adcAth = ah > maxAdcVal ? maxAdcVal : ah;
    }
    if (offset + 2U <= len) {
      const uint16_t al = wire_v2::readU16LE(payload + offset);
      adcAtl = (adcAth == 0U) ? 0U : (al > adcAth ? adcAth : al);
    }
  }

  const char* typeStr = segmentTypeCodeToStr(typeCode);
  if (isVirt) {
    VirtualSegmentAddRequestEvent evt{idStr.c_str(), typeStr,  pinNum,   nodeId,  remotePin, pwmRes, pwmFreq,
                                      initVal,       adcRes,   adcSint,  adcDelta, adcAth,   adcAtl};
    dispatcher->dispatch(evt);
  } else {
    SegmentAddRequestEvent evt{idStr.c_str(), typeStr, pinNum,  pwmRes,  pwmFreq, initVal,
                               adcRes,        adcSint, adcDelta, adcAth, adcAtl};
    dispatcher->dispatch(evt);
  }
}

void parseV2SegDelete(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (UNLIKELY(len < binary_protocol::V2_SEG_DEL_PIN_SIZE)) return;
  const uint8_t pinByte = payload[1];
  if (pinByte != binary_protocol::V2_DEL_BY_ID_SENTINEL) {
    if (!isValidManagedPin(pinByte)) return;
    SegmentRemoveRequestEvent evt{"", static_cast<int>(pinByte)};
    dispatcher->dispatch(evt);
    return;
  }
  if (len < 3U) return;
  const size_t idLen = payload[2];
  if (idLen == 0U || idLen > 31U || 3U + idLen > len) return;
  StaticString<32> idStr;
  for (size_t i = 0; i < idLen; ++i) {
    idStr += static_cast<char>(payload[3U + i]);
  }
  SegmentRemoveRequestEvent evt{idStr.c_str(), -1};
  dispatcher->dispatch(evt);
}

void parseV2AdcCfg(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (UNLIKELY(len != binary_protocol::ANALOG_INPUT_CONFIG_BASE_SIZE &&
               len != binary_protocol::ANALOG_INPUT_CONFIG_WITH_RES_SIZE)) {
    return;
  }
  const int pinNum = payload[1];
  if (UNLIKELY(!isValidManagedPin(pinNum))) return;
  const uint8_t res = (len == binary_protocol::ANALOG_INPUT_CONFIG_WITH_RES_SIZE)
                          ? payload[binary_protocol::ANALOG_INPUT_CONFIG_BASE_SIZE]
                          : 0U;
  if (res != 0U && (res < MIN_ADC_RESOLUTION || res > MAX_ADC_RESOLUTION)) return;
  SegmentUpdateAnalogInputConfigRequestEvent evt{pinNum,
                                                 wire_v2::readU16LE(payload + 2),
                                                 wire_v2::readU16LE(payload + 4),
                                                 wire_v2::readU16LE(payload + 6),
                                                 wire_v2::readU16LE(payload + 8),
                                                 res};
  dispatcher->dispatch(evt);
}

__attribute__((noinline)) bool dispatchWireV2Cold(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  switch (payload[0]) {
  case binary_protocol::OPCODE_V2_SYNC_REQ: {
    StateSyncRequestEvent evt{};
    dispatcher->dispatch(evt);
    return true;
  }

  case binary_protocol::OPCODE_V2_ADC_CFG:
    parseV2AdcCfg(payload, len, dispatcher);
    return true;

  case binary_protocol::OPCODE_V2_SEG_UPSERT:
    parseV2SegUpsert(payload, len, dispatcher);
    return true;

  case binary_protocol::OPCODE_V2_SEG_DEL:
    parseV2SegDelete(payload, len, dispatcher);
    return true;

  case binary_protocol::OPCODE_V2_FX_CTRL:
    StateParsers::parseLightingEffectFrame(payload, len, dispatcher);
    return true;

  case binary_protocol::OPCODE_V2_RULE_UPDATE: {
    if (len < binary_protocol::RULE_FRAME_MIN_SIZE) return true;
    auto evt = ruleEventPool().acquireOrHeap();
    if (evt && rule_codec::parseBinaryRuleUpdateV2(payload, len, evt->pin, evt->rule)) {
      dispatcher->dispatch(*evt);
    }
    return true;
  }

  default:
    return false;
  }
}

} // namespace

// Keep only hot real-time opcodes (0x80..0x83, 0x85..0x87) in zero-wait-state IRAM so cold
// segment/rule/config handlers never pollute I-Cache lines during rapid dashboard control.
WIRE_V2_IRAM HOT_PATH bool dispatchWireV2(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  const HotPinCommandFn hotFn = s_hotPinHandler;
  switch (payload[0]) {
  case binary_protocol::OPCODE_V2_PIN_SET: {
    if (LIKELY(len >= binary_protocol::V2_PIN_SET_SIZE)) {
      const uint8_t b = payload[1];
      const int pinNum = static_cast<int>(b & binary_protocol::V2_PIN_MASK);
      const bool targetState = (b & binary_protocol::V2_STATE_BIT) != 0U;
      if (LIKELY(hotFn != nullptr)) {
        hotFn(pinNum, targetState, RULE_ANALOG_VALUE_UNSET, binary_protocol::DEFAULT_TIMER_DISABLED,
              static_cast<uint8_t>(PinStateChangeOrigin::DashboardCommand));
      } else {
        PinStateChangeRequestEvent evt{pinNum, targetState, binary_protocol::DEFAULT_TIMER_DISABLED,
                                       PinStateChangeOrigin::DashboardCommand};
        dispatcher->dispatch(evt);
      }
    }
    return true;
  }

  case binary_protocol::OPCODE_V2_PIN_SET_TIMED: {
    if (LIKELY(len >= binary_protocol::V2_PIN_SET_TIMED_SIZE)) {
      const uint8_t b = payload[1];
      const int pinNum = static_cast<int>(b & binary_protocol::V2_PIN_MASK);
      const bool targetState = (b & binary_protocol::V2_STATE_BIT) != 0U;
      const uint16_t sec = wire_v2::readU16LE(payload + 2);
      const int timer = sec > 0U ? static_cast<int>(sec) : binary_protocol::DEFAULT_TIMER_DISABLED;
      if (LIKELY(hotFn != nullptr)) {
        hotFn(pinNum, targetState, RULE_ANALOG_VALUE_UNSET, timer,
              static_cast<uint8_t>(PinStateChangeOrigin::DashboardCommand));
      } else {
        PinStateChangeRequestEvent evt{pinNum, targetState, timer, PinStateChangeOrigin::DashboardCommand};
        dispatcher->dispatch(evt);
      }
    }
    return true;
  }

  case binary_protocol::OPCODE_V2_PWM_SET: {
    if (LIKELY(len >= binary_protocol::V2_PWM_SET_BASE_SIZE)) {
      const uint8_t b = payload[1];
      const bool hasTimer = (b & binary_protocol::V2_TIMER_BIT) != 0U;
      const int pinNum = static_cast<int>(b & binary_protocol::V2_PIN_MASK);
      const uint16_t val = wire_v2::readU16LE(payload + 2);
      int timer = binary_protocol::DEFAULT_TIMER_DISABLED;
      if (hasTimer) {
        if (UNLIKELY(len < binary_protocol::V2_PWM_SET_TIMED_SIZE)) return true;
        const uint16_t sec = wire_v2::readU16LE(payload + 4);
        if (sec > 0U) timer = static_cast<int>(sec);
      }
      if (LIKELY(hotFn != nullptr)) {
        hotFn(pinNum, val > 0U, static_cast<int16_t>(val), timer,
              static_cast<uint8_t>(PinStateChangeOrigin::DashboardCommand));
      } else {
        PinStateChangeRequestEvent evt =
            PinStateChangeRequestEvent::analog(pinNum, val, timer, PinStateChangeOrigin::DashboardCommand);
        dispatcher->dispatch(evt);
      }
    }
    return true;
  }

  case binary_protocol::OPCODE_V2_BATCH_SET: {
    if (LIKELY(len >= binary_protocol::V2_BATCH_HEADER_SIZE)) {
      const uint8_t meta = payload[1];
      const bool hasTimer = (meta & binary_protocol::V2_TIMER_BIT) != 0U;
      const uint8_t count = static_cast<uint8_t>(meta & binary_protocol::V2_PIN_MASK);
      const size_t stride =
          hasTimer ? binary_protocol::V2_BATCH_TIMED_ITEM_SIZE : binary_protocol::V2_BATCH_ITEM_SIZE;
      size_t offset = binary_protocol::V2_BATCH_HEADER_SIZE;
      for (uint8_t i = 0; i < count && offset + stride <= len; ++i) {
        const uint8_t b = payload[offset];
        const int pinNum = static_cast<int>(b & binary_protocol::V2_PIN_MASK);
        const bool targetState = (b & binary_protocol::V2_STATE_BIT) != 0U;
        const int rawTimer = hasTimer ? static_cast<int>(wire_v2::readU16LE(payload + offset + 1))
                                      : binary_protocol::DEFAULT_TIMER_DISABLED;
        const int timer = rawTimer > 0 ? rawTimer : binary_protocol::DEFAULT_TIMER_DISABLED;
        if (LIKELY(hotFn != nullptr)) {
          hotFn(pinNum, targetState, RULE_ANALOG_VALUE_UNSET, timer,
                static_cast<uint8_t>(PinStateChangeOrigin::DashboardCommand));
        } else {
          PinStateChangeRequestEvent evt{pinNum, targetState, timer, PinStateChangeOrigin::DashboardCommand};
          dispatcher->dispatch(evt);
        }
        offset += stride;
      }
    }
    return true;
  }

  case binary_protocol::OPCODE_V2_PRESENCE_ON: {
    DashboardPresenceEvent evt{true};
    dispatcher->dispatch(evt);
    return true;
  }

  case binary_protocol::OPCODE_V2_PRESENCE_OFF: {
    DashboardPresenceEvent evt{false};
    dispatcher->dispatch(evt);
    return true;
  }

  case binary_protocol::OPCODE_V2_ADC_READ: {
    if (LIKELY(len >= binary_protocol::V2_ADC_READ_SIZE)) {
      const int pinNum = payload[1];
      if (isValidManagedPin(pinNum)) {
        AnalogInputReadRequestEvent evt{pinNum};
        dispatcher->dispatch(evt);
      }
    }
    return true;
  }

  default:
    return dispatchWireV2Cold(payload, len, dispatcher);
  }
}

} // namespace uniuno

