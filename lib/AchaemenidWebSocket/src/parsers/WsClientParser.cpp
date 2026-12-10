#include "WsClientParser.h"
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
  if (UNLIKELY(_dispatcher == nullptr)) return;

  if (LIKELY(message.isBinary())) {
    const char* data = message.c_str();
    const size_t len = message.length();

    // Single pin binary format: [0x06][pin][state]
    if (LIKELY(len >= 3) && LIKELY(static_cast<uint8_t>(data[0]) == 0x06)) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      const uint8_t state = static_cast<uint8_t>(data[2]);

      Serial.printf("[WebSocket] Automation Triggered! Pin: %u, State: %u\n", pin, state);
      PinStateChangeRequestEvent event{pin, state != 0, 0, PinStateChangeOrigin::Cloudflare};
      _dispatcher->dispatch(event);
    }
    // Batch binary format: [0x08][count][pin1][state1]...
    else if (LIKELY(len >= 2) && static_cast<uint8_t>(data[0]) == 0x08) {
      const uint8_t count = static_cast<uint8_t>(data[1]);
      if (len >= 2 + (count * 2)) {
        Serial.printf("[WebSocket] Batch Automation Triggered! Actions: %u\n", count);
        for (uint8_t i = 0; i < count; ++i) {
          const uint8_t pin = static_cast<uint8_t>(data[2 + (i * 2)]);
          const uint8_t state = static_cast<uint8_t>(data[3 + (i * 2)]);
          PinStateChangeRequestEvent event{pin, state != 0, 0, PinStateChangeOrigin::Cloudflare};
          _dispatcher->dispatch(event);
        }
      }
    }
    // Single analog PWM binary format: [0x0A][pin:u8][value:u16LE]
    else if (LIKELY(len >= 4) && static_cast<uint8_t>(data[0]) == 0x0A) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      const uint16_t val = static_cast<uint16_t>(static_cast<uint8_t>(data[2])) |
                           (static_cast<uint16_t>(static_cast<uint8_t>(data[3])) << 8);
      Serial.printf("[WebSocket] Analog Automation Triggered! Pin: %u, Value: %u\n", pin, val);
      PinStateChangeRequestEvent event =
          PinStateChangeRequestEvent::analog(pin, val, 0, PinStateChangeOrigin::Cloudflare);
      _dispatcher->dispatch(event);
    }
    // Analog input config update: [0x0C][pin:u8][sint:u16LE][delta:u16LE][ath:u16LE][atl:u16LE][optional res:u8]
    else if ((len == 10 || len == 11) && static_cast<uint8_t>(data[0]) == 0x0C) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      const uint16_t sint = static_cast<uint16_t>(static_cast<uint8_t>(data[2])) |
                            (static_cast<uint16_t>(static_cast<uint8_t>(data[3])) << 8);
      const uint16_t delta = static_cast<uint16_t>(static_cast<uint8_t>(data[4])) |
                             (static_cast<uint16_t>(static_cast<uint8_t>(data[5])) << 8);
      const uint16_t ath = static_cast<uint16_t>(static_cast<uint8_t>(data[6])) |
                           (static_cast<uint16_t>(static_cast<uint8_t>(data[7])) << 8);
      const uint16_t atl = static_cast<uint16_t>(static_cast<uint8_t>(data[8])) |
                           (static_cast<uint16_t>(static_cast<uint8_t>(data[9])) << 8);
      const uint8_t res = (len == 11) ? static_cast<uint8_t>(data[10]) : 0;
      if (isValidManagedPin(pin) && (res == 0 || (res >= MIN_ADC_RESOLUTION && res <= MAX_ADC_RESOLUTION))) {
        SegmentUpdateAnalogInputConfigRequestEvent event{pin, sint, delta, ath, atl, res};
        _dispatcher->dispatch(event);
      }
    }
    // On-demand analog input read: [0x0D][pin:u8]
    else if (len >= 2 && static_cast<uint8_t>(data[0]) == 0x0D) {
      const uint8_t pin = static_cast<uint8_t>(data[1]);
      if (isValidManagedPin(pin)) {
        AnalogInputReadRequestEvent event{pin};
        _dispatcher->dispatch(event);
      }
    }
    // Digital rule updates (0x05 / 0x0B / 0x12 conditional) — pooled zero-heap event reuse
    else if (len >= 4 && (static_cast<uint8_t>(data[0]) == 0x05 || static_cast<uint8_t>(data[0]) == 0x0B ||
                          static_cast<uint8_t>(data[0]) == 0x12)) {
      auto event = uniuno::ruleEventPool().acquireOrHeap();
      if (event &&
          rule_codec::parseBinaryRuleUpdate(reinterpret_cast<const uint8_t*>(data), len, event->pin, event->rule)) {
        _dispatcher->dispatch(*event);
      }
    }
    // Multi-range analog rules update (0x0E / 0x13 conditional) — pooled zero-heap event reuse
    else if (len >= 3 && (static_cast<uint8_t>(data[0]) == 0x0E || static_cast<uint8_t>(data[0]) == 0x13 ||
                          static_cast<uint8_t>(data[0]) == 0x14)) {
      auto event = uniuno::ruleEventPool().acquireOrHeap();
      if (event && rule_codec::parseBinaryAnalogRangeUpdate(reinterpret_cast<const uint8_t*>(data), len, event->pin,
                                                            event->rule)) {
        _dispatcher->dispatch(*event);
      }
    }
  } else {
    // Zero-copy text message view directly over internal WebSocket buffer (avoids String heap copy)
    const char* text = message.c_str();
    const size_t textLen = message.length();
    if (text == nullptr || textLen == 0U) return;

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
      Serial.printf("[WebSocket] Text: %s\n", text);
    }
  }
}

} // namespace uniuno
