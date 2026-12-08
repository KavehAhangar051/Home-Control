#include "WebSocketClient.h"
#include <Arduino.h>
#include <WiFiClientSecure.h>
#include <tiny_websockets/network/generic_esp/generic_esp_clients.hpp>
#include <Optimization/CompilerTraits.h>
#include <Timer/Optimization/TimerAsm.h>
#include <utility>
#include <cstring>
#include "WssUrlParser.h"
#include "../parsers/WsClientParser.h"
#include <WiFi.h>
#ifdef ESP32
#include <esp_heap_caps.h>
#endif

namespace uniuno {

// SSL client bypasses cert validation for embedded flexibility
class InsecureEsp32TcpClient : public websockets::network::GenericEspTcpClient<WiFiClientSecure> {
public:
  InsecureEsp32TcpClient() { client.setInsecure(); }
  ~InsecureEsp32TcpClient() { client.stop(); }
};

AchaemenidWebSocketClient::AchaemenidWebSocketClient(IEventDispatcher* dispatcher, StateProvider stateProvider)
    : firstConnection_(true), nextConnectAttemptTime_(0), dispatcher_(dispatcher),
      stateProvider_(std::move(stateProvider)), parser_(dispatcher_) {}

AchaemenidWebSocketClient::~AchaemenidWebSocketClient() {
  stop();
  if (connectTaskHandle_) {
    vTaskDelete(connectTaskHandle_);
    connectTaskHandle_ = nullptr;
  }
  if (client_) {
    delete client_;
    client_ = nullptr;
  }
}

void AchaemenidWebSocketClient::sendText(const char* payload, size_t len) {
  if (UNLIKELY(payload == nullptr || len == 0U || (flags_ & FLAG_CONNECTING) || client_ == nullptr)) return;

  portENTER_CRITICAL(&clientMux_);
  const bool canSend = (client_ != nullptr && client_->available());
  portEXIT_CRITICAL(&clientMux_);

  if (LIKELY(canSend)) {
    client_->send(payload, len);
  }
}

void AchaemenidWebSocketClient::sendText(const char* payload) {
  if (UNLIKELY(payload == nullptr)) return;
  sendText(payload, std::strlen(payload));
}

void AchaemenidWebSocketClient::sendText(const String& payload) {
  sendText(payload.c_str(), payload.length());
}

void AchaemenidWebSocketClient::requestConfig() {
  static constexpr char kGetConfig[] = "{\"type\":\"get_config\"}";
  sendText(kGetConfig, sizeof(kGetConfig) - 1U);
}

void AchaemenidWebSocketClient::syncPinState(int pin, bool state, int16_t analogValue, uint8_t resolution) {
  char payload[96];
  int written = 0;
  if (analogValue >= 0) {
    written = snprintf(payload, sizeof(payload),
                       "{\"type\":\"sync_pin\",\"pin\":%d,\"state\":%s,\"value\":%d,\"resolution\":%u}", pin,
                       state ? "true" : "false", static_cast<int>(analogValue), static_cast<unsigned int>(resolution));
  } else {
    written = snprintf(payload, sizeof(payload), "{\"type\":\"sync_pin\",\"pin\":%d,\"state\":%s}", pin,
                       state ? "true" : "false");
  }
  if (written > 0) {
    const size_t len =
        (static_cast<size_t>(written) < sizeof(payload)) ? static_cast<size_t>(written) : (sizeof(payload) - 1U);
    sendText(payload, len);
  }
}

void AchaemenidWebSocketClient::reportRuleEvent(const CloudRuleEventRequestEvent& event) {
  if (!isNetworkAvailable()) return;
  char payload[1024];
  int written = 0;

  if (event.isAnalogRange) {
    written = std::snprintf(payload, sizeof(payload),
                            "{\"type\":\"rule_event\",\"trigger\":\"analog_range\",\"pin\":%d,"
                            "\"state\":%s,\"value\":%d,\"resolution\":%u,\"rangeId\":%u,"
                            "\"edge\":\"%s\",\"hasLocalConditions\":%s,\"conditionsPassed\":%s}",
                            event.pin, event.state ? "true" : "false", static_cast<int>(event.analogValue),
                            static_cast<unsigned int>(event.resolution), static_cast<unsigned int>(event.rangeId),
                            event.entering ? "enter" : "exit", event.hasLocalConditions ? "true" : "false",
                            event.conditionsPassed ? "true" : "false");
  } else {
    written = std::snprintf(payload, sizeof(payload),
                            "{\"type\":\"rule_event\",\"trigger\":\"digital\",\"pin\":%d,"
                            "\"state\":%s,\"workerActions\":[",
                            event.pin, event.state ? "true" : "false");
    if (written <= 0 || static_cast<size_t>(written) >= sizeof(payload)) return;
    size_t offset = static_cast<size_t>(written);
    const uint8_t count =
        event.workerActionCount > MAX_RULE_ACTIONS_PER_SIDE ? MAX_RULE_ACTIONS_PER_SIDE : event.workerActionCount;
    for (uint8_t i = 0; i < count; ++i) {
      const CloudRuleActionResult& action = event.workerActions[i];
      const int appended =
          std::snprintf(payload + offset, sizeof(payload) - offset,
                        "%s{\\\"index\\\":%u,\\\"conditionsPassed\\\":%s,\\\"hasLocalConditions\\\":%s}",
                        i == 0 ? "" : ",", static_cast<unsigned int>(action.index),
                        action.conditionsPassed ? "true" : "false", action.hasLocalConditions ? "true" : "false");
      if (appended <= 0 || static_cast<size_t>(appended) >= sizeof(payload) - offset) return;
      offset += static_cast<size_t>(appended);
    }
    const int closing = std::snprintf(payload + offset, sizeof(payload) - offset, "]}");
    if (closing <= 0 || static_cast<size_t>(closing) >= sizeof(payload) - offset) return;
    offset += static_cast<size_t>(closing);
    written = static_cast<int>(offset);
  }

  if (written > 0 && static_cast<size_t>(written) < sizeof(payload)) {
    sendText(payload, static_cast<size_t>(written));
  }
}

void AchaemenidWebSocketClient::begin(const String& serverUrl) {
  if (UNLIKELY(flags_ & FLAG_RUNNING)) return;
  config_.serverUrl = serverUrl.c_str();
  portENTER_CRITICAL(&flagsMux_);
  flags_ |= FLAG_RUNNING;
  if (WiFi.status() == WL_CONNECTED)
    flags_ |= FLAG_NETWORK;
  else
    flags_ &= ~FLAG_NETWORK;
  portEXIT_CRITICAL(&flagsMux_);
  lastPingTime_ = 0;
  lastPollCycle_ = uniuno::asm_opt::get_cpu_cycle_count() - uniuno::asm_opt::ms_to_cycles(50);
  lastConnectAttemptTime_ = 0;
  nextConnectAttemptTime_ = 0;
  hasConnectAttempted_ = false;
  pendingOpenSync_ = false;
  consecutiveFailures_ = 0;
}

void AchaemenidWebSocketClient::setNetworkAvailable(bool available) {
  portENTER_CRITICAL(&flagsMux_);
  if (available)
    flags_ |= FLAG_NETWORK;
  else
    flags_ &= ~FLAG_NETWORK;
  portEXIT_CRITICAL(&flagsMux_);
}

void AchaemenidWebSocketClient::stop() {
  portENTER_CRITICAL(&flagsMux_);
  flags_ &= ~FLAG_RUNNING;
  portEXIT_CRITICAL(&flagsMux_);
  pendingOpenSync_ = false;
  if (client_) {
    client_->close();
  }
}

void AchaemenidWebSocketClient::connectTask(void* param) {
  AchaemenidWebSocketClient* self = static_cast<AchaemenidWebSocketClient*>(param);
  self->doConnect();
  portENTER_CRITICAL(&self->flagsMux_);
  self->flags_ &= ~FLAG_CONNECTING;
  portEXIT_CRITICAL(&self->flagsMux_);
  self->connectTaskHandle_ = nullptr;
  vTaskDelete(nullptr);
}

void AchaemenidWebSocketClient::doConnect() {
  Serial.println("[WebSocket] [Task] Connecting to Cloudflare Worker...");

  portENTER_CRITICAL(&clientMux_);
  websockets::WebsocketsClient* oldClient = client_;
  client_ = nullptr;
  portEXIT_CRITICAL(&clientMux_);

  if (oldClient) {
    oldClient->close();
    delete oldClient;
  }

  auto secureClient = std::make_shared<InsecureEsp32TcpClient>();
  websockets::WebsocketsClient* newClient = new websockets::WebsocketsClient(secureClient);

  newClient->onMessage([this](const websockets::WebsocketsMessage& msg) { this->onMessageCallback(msg); });
  newClient->onEvent([this](websockets::WebsocketsEvent ev, const String& data) { this->onEventsCallback(ev, data); });

#ifdef ESP32
  Serial.printf("[WebSocket] [Task] free8=%u, maxAlloc8=%u (internal=%lu)\n",
                static_cast<unsigned>(heap_caps_get_free_size(MALLOC_CAP_8BIT)),
                static_cast<unsigned>(heap_caps_get_largest_free_block(MALLOC_CAP_8BIT)),
                static_cast<unsigned long>(ESP.getFreeHeap()));
#endif

  pendingOpenSync_ = false;
  bool connected = false;
  if (config_.isValid()) {
    Serial.printf("[WebSocket] [Task] Connecting to configured URL: %s\n", config_.serverUrl.c_str());
    ParsedWssUrl parsed{};
    if (parseWssUrl(config_.serverUrl.c_str(), parsed)) {
      // Use 3-arg connect() so WebsocketsClient preserves InsecureEsp32TcpClient
      // instead of calling upgradeToSecuredConnection() and overwriting it.
      connected = newClient->connect(parsed.host, parsed.port, parsed.path);
    } else {
      connected = newClient->connect(config_.serverUrl.c_str());
    }
  } else {
    Serial.println("[WebSocket] [Task] Fallback: Connecting to default apii.agkalaa.ir");
    connected = newClient->connect("apii.agkalaa.ir", 443, "/ws");
  }

  lastConnectAttemptTime_ = millis();
  hasConnectAttempted_ = true;

  if (LIKELY(connected)) {
    portENTER_CRITICAL(&clientMux_);
    client_ = newClient;
    portEXIT_CRITICAL(&clientMux_);
    consecutiveFailures_ = 0;
    nextConnectAttemptTime_ = 0;
    Serial.println("[WebSocket] [Task] Connected successfully!");
#ifdef ESP32
    Serial.printf("[WebSocket] [Task] Post-connect: free8=%u maxAlloc8=%u stackHWM=%lu\n",
                  static_cast<unsigned>(heap_caps_get_free_size(MALLOC_CAP_8BIT)),
                  static_cast<unsigned>(heap_caps_get_largest_free_block(MALLOC_CAP_8BIT)),
                  static_cast<unsigned long>(uxTaskGetStackHighWaterMark(nullptr)));
#endif
    lastPingTime_ = lastConnectAttemptTime_;
  } else {
    // Release failed TLS/WebSocket client immediately so its heap is free before next retry.
    newClient->close();
    delete newClient;
    if (consecutiveFailures_ < 255) ++consecutiveFailures_;
    const unsigned long retryDelay =
        consecutiveFailures_ >= WS_MAX_FAST_RETRIES ? WS_RETRY_DELAY_AFTER_MAX_FAILURES_MS : WS_RETRY_DELAY_MS;
    nextConnectAttemptTime_ = lastConnectAttemptTime_ + retryDelay;
    Serial.printf("[WebSocket] [Task] Connection failed (%u consecutive failures). Next retry in %lu ms.\n",
                  static_cast<unsigned int>(consecutiveFailures_), retryDelay);
  }
}

/**
 * @brief High-performance non-blocking loop with throttled adaptive polling.
 * Eliminates unconstrained socket polling and reduces 64-bit millis() division overhead.
 */
HOT_PATH void AchaemenidWebSocketClient::loop() {
  // 1-cycle bitmask validation: must have FLAG_RUNNING and FLAG_NETWORK set, and FLAG_CONNECTING clear
  if (UNLIKELY((flags_ & (FLAGS_CAN_POLL | FLAG_CONNECTING)) != FLAGS_CAN_POLL)) return;

  if (client_ && LIKELY(client_->available())) {
    if (UNLIKELY(pendingOpenSync_)) {
      pendingOpenSync_ = false;
      if (pendingSyncIsFirst_) {
        Serial.println("[WebSocket] Sending initial state & config request...");
        sendText("{\"type\":\"get_all_states\"}");
      } else {
        Serial.println("[WebSocket] Sending reconnect state sync & config request...");
        sendText(stateProvider_ ? stateProvider_() : "{}");
      }
      requestConfig();
    }

    // 4-cycle CCOUNT hardware throttle (~66 Hz / 15ms) — zero millis() calls when idle!
    if (LIKELY(!uniuno::asm_opt::is_cycle_interval_elapsed(
            lastPollCycle_, uniuno::asm_opt::ms_to_cycles(WS_CLIENT_POLL_INTERVAL_MS)))) {
      return;
    }

    client_->poll();

    const unsigned long now = millis();
    if (UNLIKELY(uniuno::asm_opt::is_timer_expired(now, lastPingTime_ + WS_PING_INTERVAL_MS))) {
      client_->ping();
      lastPingTime_ = now;
    }
    return;
  }

  // Disconnected path: gate reconnect deadline check with 50ms CCOUNT throttle
  if (LIKELY(!uniuno::asm_opt::is_cycle_interval_elapsed(lastPollCycle_, uniuno::asm_opt::ms_to_cycles(50)))) {
    return;
  }

  // Branchless assembly expiration check (wrap-safe for millis rollover)
  const unsigned long now = millis();
  if (hasConnectAttempted_ && !uniuno::asm_opt::is_timer_expired(now, nextConnectAttemptTime_)) {
    return;
  }

  if (externalTlsBusy_ != nullptr && externalTlsBusy_()) {
    return;
  }

  portENTER_CRITICAL(&flagsMux_);
  flags_ |= FLAG_CONNECTING;
  portEXIT_CRITICAL(&flagsMux_);

  const BaseType_t taskResult =
      xTaskCreatePinnedToCore(AchaemenidWebSocketClient::connectTask, "wsConnect", WS_CONNECT_TASK_STACK, this,
                              WS_CONNECT_TASK_PRIO, &connectTaskHandle_, WS_CONNECT_TASK_CORE);

  if (UNLIKELY(taskResult != pdPASS)) {
    lastConnectAttemptTime_ = millis();
    hasConnectAttempted_ = true;
    if (consecutiveFailures_ < 255) ++consecutiveFailures_;
    portENTER_CRITICAL(&flagsMux_);
    flags_ &= ~FLAG_CONNECTING;
    portEXIT_CRITICAL(&flagsMux_);
    connectTaskHandle_ = nullptr;
    const unsigned long nextRetryDelay =
        consecutiveFailures_ >= WS_MAX_FAST_RETRIES ? WS_RETRY_DELAY_AFTER_MAX_FAILURES_MS : WS_RETRY_DELAY_MS;
    nextConnectAttemptTime_ = lastConnectAttemptTime_ + nextRetryDelay;
    Serial.printf("[WebSocket] Failed to create connection task (%u consecutive failures). Next retry in %lu ms.\n",
                  static_cast<unsigned int>(consecutiveFailures_), nextRetryDelay);
  }
}

void AchaemenidWebSocketClient::onMessageCallback(const websockets::WebsocketsMessage& message) {
  parser_.parseMessage(message);
}

void AchaemenidWebSocketClient::onEventsCallback(websockets::WebsocketsEvent event, const String& /*data*/) {
  if (event == websockets::WebsocketsEvent::ConnectionOpened) {
    bool isFirst;
    portENTER_CRITICAL(&firstConnMux_);
    isFirst = firstConnection_;
    if (firstConnection_) firstConnection_ = false;
    portEXIT_CRITICAL(&firstConnMux_);

    if (isFirst) {
      Serial.println("[WebSocket] Connection Opened (First). Queuing config and states request...");
    } else {
      Serial.println("[WebSocket] Connection Reopened. Queuing config and state sync...");
    }
    pendingSyncIsFirst_ = isFirst;
    pendingOpenSync_ = true;
  } else if (event == websockets::WebsocketsEvent::ConnectionClosed) {
    pendingOpenSync_ = false;
    Serial.println("[WebSocket] Connection Closed");
  }
}

} // namespace uniuno
