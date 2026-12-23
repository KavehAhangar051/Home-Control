#pragma once

#include <Arduino.h>
#include <Events/IEventDispatcher.h>

#include "MqttCommandDispatcher.h"

namespace uniuno {

class StateParsers : public IMqttPayloadHandler {
public:
  bool canHandle(uint8_t cmdType) const override;
  void handle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) override;
  static void parseLightingEffectFrame(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);

private:
  void parseTogglePin(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);
  void parseAutomationToggle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);
  void parseBatchToggle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);
  void parseSyncState(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);
  void parseSetAnalogOutput(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);
  void parseReadAnalogInput(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);
  void parseLightingEffect(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);
};

} // namespace uniuno
