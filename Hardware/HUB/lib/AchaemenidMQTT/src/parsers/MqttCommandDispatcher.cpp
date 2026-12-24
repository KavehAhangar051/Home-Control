#include "MqttCommandDispatcher.h"
#include "WireV2Dispatcher.h"
#include <Utilities/logging.h>
#include <Optimization/CompilerTraits.h>

#ifdef ESP32
#include <esp_attr.h>
#define MQTT_DISP_IRAM IRAM_ATTR
#else
#define MQTT_DISP_IRAM
#endif

namespace uniuno {

MqttCommandDispatcher::MqttCommandDispatcher() {}

MqttCommandDispatcher::~MqttCommandDispatcher() {
  // In a real system, you might delete handlers if the dispatcher owns them,
  // but here we assume the application layer owns the lifecycle (Dependency Injection).
}

void MqttCommandDispatcher::registerHandler(IMqttPayloadHandler* handler) {
  if (handlerCount_ < MAX_HANDLERS && handler != nullptr) {
    handlers_[handlerCount_++] = handler;
  }
}

MQTT_DISP_IRAM HOT_PATH void MqttCommandDispatcher::handlePayload(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (UNLIKELY(dispatcher == nullptr || payload == nullptr || len == 0)) return;

  uint8_t cmdType = payload[0];

  // Fast path: Achaemenid Wire v2 (0x80..0x9F) uses direct O(1) switch dispatch (zero virtual calls)
  if (LIKELY(cmdType >= 0x80U)) {
    if (UNLIKELY(!dispatchWireV2(payload, len, dispatcher))) {
      WARNINGF(FMT_COMPILE("[MQTT Handler] Unknown v2 opcode: 0x{:02X}"), cmdType);
    }
    return;
  }

  // Fallback for legacy JSON
  if (UNLIKELY(cmdType == '{')) {
    WARNING("[MQTT Handler] Legacy JSON is no longer supported to save memory. Ignoring.");
    return;
  }

  bool handled = false;
  for (int i = 0; i < handlerCount_; ++i) {
    if (handlers_[i]->canHandle(cmdType)) {
      handlers_[i]->handle(payload, len, dispatcher);
      handled = true;
      break;
    }
  }

  if (!handled) {
    WARNINGF(FMT_COMPILE("[MQTT Handler] Unknown binary command type or no handler found: 0x{:02X}"), cmdType);
  }
}

} // namespace uniuno
