#include "WsClientParser.h"
#include <Utilities/modern_format.h>
#include <AchaemenidBinaryProtocol.generated.h>
#include <AppEvents.h>
#include <PinManager.h>
#include <ArduinoJson.h>
#include <Optimization/CompilerTraits.h>
#include <AchaemenidConfigProtocol.h>
#include <cstdlib>
#include <cstring>
#include <memory>

namespace uniuno {

WsClientParser::WsClientParser(IEventDispatcher* dispatcher) : _dispatcher(dispatcher) {}

/**
 * @brief Parse incoming WebSocket messages (binary automations or JSON config).
 */
HOT_PATH void WsClientParser::parseMessage(const websockets::WebsocketsMessage& message) {
  parseRaw(message.c_str(), message.length(), message.isBinary());
}

HOT_PATH void WsClientParser::parseRaw(const char* data, size_t len, bool isBinary) {
  if (UNLIKELY(_dispatcher == nullptr || data == nullptr || len == 0U)) return;

  if (LIKELY(isBinary)) {
    const uint8_t opcode = static_cast<uint8_t>(data[0]);

    // Single pin binary format: [0x06][pin][state]
    if (LIKELY(len >= binary_protocol::AUTOMATION_PIN_MIN_SIZE) &&
        LIKELY(opcode == binary_protocol::OPCODE_AUTOMATION_TOGGLE)) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      const uint8_t state = static_cast<uint8_t>(data[2]);

      uniuno::fmt_util::serialPrintf("[WebSocket] Automation Triggered! Pin: %u, State: %u\n", pin, state);
      PinStateChangeRequestEvent event{pin, state != 0, 0, PinStateChangeOrigin::Cloudflare};
      _dispatcher->dispatch(event);
    }
    // Batch binary format: [0x08][count][pin1][state1]...
    else if (LIKELY(len >= binary_protocol::BATCH_HEADER_SIZE) && opcode == binary_protocol::OPCODE_BATCH_PINS) {
      const uint8_t count = static_cast<uint8_t>(data[1]);
      if (len >= binary_protocol::BATCH_HEADER_SIZE +
                     (static_cast<size_t>(count) * binary_protocol::BATCH_COMPACT_WS_ACTION_SIZE)) {
        uniuno::fmt_util::serialPrintf("[WebSocket] Batch Automation Triggered! Actions: %u\n", count);
        for (uint8_t i = 0; i < count; ++i) {
          const size_t actOffset = binary_protocol::BATCH_HEADER_SIZE +
                                   (static_cast<size_t>(i) * binary_protocol::BATCH_COMPACT_WS_ACTION_SIZE);
          const uint8_t pin = static_cast<uint8_t>(data[actOffset]);
          const uint8_t state = static_cast<uint8_t>(data[actOffset + 1]);
          PinStateChangeRequestEvent event{pin, state != 0, 0, PinStateChangeOrigin::Cloudflare};
          _dispatcher->dispatch(event);
        }
      }
    }
    // Single analog PWM binary format: [0x0A][pin:u8][value:u16LE]
    else if (LIKELY(len >= binary_protocol::ANALOG_COMMAND_COMPACT_SIZE) &&
             opcode == binary_protocol::OPCODE_SET_ANALOG_OUTPUT) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      const uint16_t val = static_cast<uint16_t>(static_cast<uint8_t>(data[2])) |
                           (static_cast<uint16_t>(static_cast<uint8_t>(data[3])) << 8);
      uniuno::fmt_util::serialPrintf("[WebSocket] Analog Automation Triggered! Pin: %u, Value: %u\n", pin, val);
      PinStateChangeRequestEvent event =
          PinStateChangeRequestEvent::analog(pin, val, 0, PinStateChangeOrigin::Cloudflare);
      _dispatcher->dispatch(event);
    }
    // Analog input config update: [0x0C][pin:u8][sint:u16LE][delta:u16LE][ath:u16LE][atl:u16LE][optional res:u8]
    else if ((len == binary_protocol::ANALOG_INPUT_CONFIG_BASE_SIZE ||
              len == binary_protocol::ANALOG_INPUT_CONFIG_WITH_RES_SIZE) &&
             opcode == binary_protocol::OPCODE_UPDATE_ANALOG_INPUT_CONFIG) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      const uint16_t sint = static_cast<uint16_t>(static_cast<uint8_t>(data[2])) |
                            (static_cast<uint16_t>(static_cast<uint8_t>(data[3])) << 8);
      const uint16_t delta = static_cast<uint16_t>(static_cast<uint8_t>(data[4])) |
                             (static_cast<uint16_t>(static_cast<uint8_t>(data[5])) << 8);
      const uint16_t ath = static_cast<uint16_t>(static_cast<uint8_t>(data[6])) |
                           (static_cast<uint16_t>(static_cast<uint8_t>(data[7])) << 8);
      const uint16_t atl = static_cast<uint16_t>(static_cast<uint8_t>(data[8])) |
                           (static_cast<uint16_t>(static_cast<uint8_t>(data[9])) << 8);
      const uint8_t res = (len == binary_protocol::ANALOG_INPUT_CONFIG_WITH_RES_SIZE)
                              ? static_cast<uint8_t>(data[binary_protocol::ANALOG_INPUT_CONFIG_BASE_SIZE])
                              : 0;
      if (isValidManagedPin(pin) && (res == 0 || (res >= MIN_ADC_RESOLUTION && res <= MAX_ADC_RESOLUTION))) {
        SegmentUpdateAnalogInputConfigRequestEvent event{pin, sint, delta, ath, atl, res};
        _dispatcher->dispatch(event);
      }
    }
    // On-demand analog input read: [0x0D][pin:u8]
    else if (len >= binary_protocol::READ_ANALOG_INPUT_BUFFER_SIZE &&
             opcode == binary_protocol::OPCODE_READ_ANALOG_INPUT) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      if (isValidManagedPin(pin)) {
        AnalogInputReadRequestEvent event{pin};
        _dispatcher->dispatch(event);
      }
    }
    // Digital rule updates (0x05 / 0x0B / 0x12 conditional) — pooled zero-heap event reuse
    else if (len >= binary_protocol::RULE_FRAME_MIN_SIZE &&
             (opcode == binary_protocol::OPCODE_UPDATE_RULE || opcode == binary_protocol::OPCODE_UPDATE_RULE_ANALOG ||
              opcode == binary_protocol::OPCODE_UPDATE_RULE_CONDITIONAL)) {
      auto event = uniuno::ruleEventPool().acquireOrHeap();
      if (event &&
          rule_codec::parseBinaryRuleUpdate(reinterpret_cast<const uint8_t*>(data), len, event->pin, event->rule)) {
        _dispatcher->dispatch(*event);
      }
    }
    // Multi-range analog rules update (0x0E / 0x13 conditional / 0x14 V3) — pooled zero-heap event reuse
    else if (len >= binary_protocol::ANALOG_RANGE_HEADER_SIZE &&
             (opcode == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES ||
              opcode == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_CONDITIONAL ||
              opcode == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_V3)) {
      auto event = uniuno::ruleEventPool().acquireOrHeap();
      if (event && rule_codec::parseBinaryAnalogRangeUpdate(reinterpret_cast<const uint8_t*>(data), len, event->pin,
                                                            event->rule)) {
        _dispatcher->dispatch(*event);
      }
    }
  } else {
    // Zero-copy text message view directly over ring/WebSocket buffer (avoids String heap copy)
    const char* text = data;
    const size_t textLen = len;

    if (textLen >= 10U && std::strncmp(text, "ESP_CFG_V2", 10U) == 0) {
      Serial.println("[WebSocket] Received Config payload");
      AchaemenidConfigProtocol configParser;
      std::unique_ptr<ConfigHeaderResult> header(new (std::nothrow) ConfigHeaderResult());
      if (!header) {
        Serial.println("[WebSocket] Out of heap memory allocating configuration header.");
        return;
      }
      if (configParser.parseStream(text, header.get()) &&
          (header->segmentsProvided || header->auxNodesProvided || header->hwModulesProvided || header->wifiProvided ||
           header->apProvided || header->mdnsProvided || header->mqtt.valid)) {
        ConfigLoadedEvent event;
        event.header = header.get();
        event.rawConfigPayload = text;
        event.hasParsedConfig = true;
        event.pinCount = header->segmentCount;
        event.mqtt = header->mqtt;
        event.wifiCount = header->wifiCount;
        for (int i = 0; i < header->wifiCount; ++i)
          event.wifi[i] = header->wifi[i];
        _dispatcher->dispatch(event);
      } else {
        Serial.println("[WebSocket] Rejected invalid configuration payload.");
      }
    } else if (std::strstr(text, "\"state_sync\"") != nullptr) {
      Serial.println("[WebSocket] Received state_sync payload from Cloudflare");
      DynamicJsonDocument doc(2048);
      DeserializationError error = deserializeJson(doc, text, textLen);
      if (!error) {
        JsonObject states = doc.containsKey("states") ? doc["states"].as<JsonObject>() : JsonObject();
        JsonObject values = doc.containsKey("values") ? doc["values"].as<JsonObject>() : JsonObject();

        if (!states.isNull()) {
          for (JsonPair kv : states) {
            const bool state = kv.value().as<bool>();
            // For analog_output pins that are ON and present in "values", let the "values" pass apply the exact duty
            // directly.
            if (state && !values.isNull() && values.containsKey(kv.key())) {
              continue;
            }
            // Zero-heap integer parsing directly via standard atoi
            const int pin = atoi(kv.key().c_str());
            PinStateChangeRequestEvent event{pin, state, 0, PinStateChangeOrigin::Cloudflare};
            _dispatcher->dispatch(event);
          }
        }
        if (!values.isNull()) {
          for (JsonPair kv : values) {
            // Respect explicit OFF boolean state when both maps contain the pin
            if (!states.isNull() && states.containsKey(kv.key()) && !states[kv.key()].as<bool>()) {
              continue;
            }
            const int pin = atoi(kv.key().c_str());
            const int rawVal = kv.value().as<int>();
            const uint16_t clamped = rawVal <= 0 ? 0
                                                 : (rawVal > MAX_ANALOG_OUTPUT_VALUE ? MAX_ANALOG_OUTPUT_VALUE
                                                                                     : static_cast<uint16_t>(rawVal));
            PinStateChangeRequestEvent event =
                PinStateChangeRequestEvent::analog(pin, clamped, 0, PinStateChangeOrigin::Cloudflare);
            _dispatcher->dispatch(event);
          }
        }
        Serial.println("[WebSocket] Initial states applied successfully.");
      }
    } else {
      // text is a zero-copy view over the WebSocket ring buffer and may not be NUL-terminated.
      Serial.print(fmt::format(FMT_COMPILE("[WebSocket] Text: {}\n"), fmt::string_view(text, textLen)).c_str());
    }
  }
}

} // namespace uniuno
