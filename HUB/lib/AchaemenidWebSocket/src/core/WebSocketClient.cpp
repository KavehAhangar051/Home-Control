#include "WebSocketClient.h"
#include <Arduino.h>
#include <Utilities/modern_format.h>
#include <RadioCoordinator.h>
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
#if !defined(UNIUNO_NATIVE_TEST) && defined(__has_include) && __has_include(<lwip_sock_rx_hook.h>)
#include <lwip_sock_rx_hook.h>
#endif
#endif

namespace uniuno {

// SSL client bypasses cert validation for embedded flexibility and enforces bounded socket/TLS timeouts.
class InsecureEsp32TcpClient : public websockets::network::GenericEspTcpClient<WiFiClientSecure> {
public:
  InsecureEsp32TcpClient() {
    client.setInsecure();
    client.setHandshakeTimeout(10); // 10s max TLS handshake
    client.setTimeout(2000);        // 2s max socket read/write (avoids 30s default stall)
  }
  ~InsecureEsp32TcpClient() { client.stop(); }
};

AchaemenidWebSocketClient::AchaemenidWebSocketClient(IEventDispatcher* dispatcher, StateProvider stateProvider)
    : dispatcher_(dispatcher), stateProvider_(std::move(stateProvider)), parser_(dispatcher_) {}

AchaemenidWebSocketClient::~AchaemenidWebSocketClient() {
  core1TaskHandle_.cancel();
  stop();
  if (!usesExternalWorker_) {
    // Wait briefly for the dedicated Core 0 worker task to exit cleanly before destroying rings/members.
    for (int i = 0; i < 100 && workerTaskHandle_.load(std::memory_order_acquire) != nullptr; ++i) {
      vTaskDelay(pdMS_TO_TICKS(10));
    }
    TaskHandle_t remaining = workerTaskHandle_.exchange(nullptr, std::memory_order_acq_rel);
    if (remaining != nullptr) {
      vTaskDelete(remaining);
    }
  }
  unregisterSocketRxHook();
  if (client_ != nullptr) {
    client_->close();
    delete client_;
    client_ = nullptr;
  }
}

void AchaemenidWebSocketClient::attachCore0Worker(TaskHandle_t workerHandle) {
  usesExternalWorker_ = (workerHandle != nullptr);
  workerTaskHandle_.store(workerHandle, std::memory_order_release);
  notifyWorker();
}

#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
IRAM_ATTR
#endif
void AchaemenidWebSocketClient::onLwipSocketRx(int /*fd*/, void* ctx) {
  auto* self = static_cast<AchaemenidWebSocketClient*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->notifyWorker();
  }
}

void AchaemenidWebSocketClient::unregisterSocketRxHook() {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
  if (registeredHookFd_ >= 0) {
    lwip_unregister_sock_rx_hook(registeredHookFd_);
    registeredHookFd_ = -1;
  }
#endif
}

uint32_t AchaemenidWebSocketClient::core0StepThunk(void* ctx) {
  auto* self = static_cast<AchaemenidWebSocketClient*>(ctx);
  return (self != nullptr) ? self->stepCore0Io() : 250U;
}

void AchaemenidWebSocketClient::attachExecutor(Executor* executor) {
  core1TaskHandle_.cancel();
  if (executor == nullptr) return;
  core1TaskHandle_ = executor->executeRawEventDriven(&AchaemenidWebSocketClient::core1TaskThunk, this);
  if (pendingOpenSync_.load(std::memory_order_acquire) || rxRing_.hasPending()) {
    core1TaskHandle_.wake();
  }
}

AsyncState AchaemenidWebSocketClient::core1TaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidWebSocketClient*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->loop();
    if (UNLIKELY(self->rxRing_.hasPending() || self->pendingOpenSync_.load(std::memory_order_acquire))) {
      self->core1TaskHandle_.wake();
    }
  }
  return AsyncState::Pending;
}

void AchaemenidWebSocketClient::notifyWorker() {
  TaskHandle_t handle = workerTaskHandle_.load(std::memory_order_acquire);
  if (LIKELY(handle != nullptr)) {
    xTaskNotifyGive(handle);
  }
}

void AchaemenidWebSocketClient::sendText(const char* payload, size_t len) {
  if (UNLIKELY(payload == nullptr || len == 0U || !connected_.load(std::memory_order_acquire))) {
    return;
  }

  if (LIKELY(txRing_.push(reinterpret_cast<const uint8_t*>(payload), len))) {
    notifyWorker();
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
  size_t written = 0;
  if (analogValue >= 0) {
    written = uniuno::fmt_util::format_bounded(
        payload, sizeof(payload),
        FMT_COMPILE("{{\"type\":\"sync_pin\",\"pin\":{},\"state\":{},\"value\":{},\"resolution\":{}}}"), pin,
        state ? "true" : "false", static_cast<int>(analogValue), static_cast<unsigned int>(resolution));
  } else {
    written = uniuno::fmt_util::format_bounded(payload, sizeof(payload),
                                               FMT_COMPILE("{{\"type\":\"sync_pin\",\"pin\":{},\"state\":{}}}"), pin,
                                               state ? "true" : "false");
  }
  if (written > 0 && written < sizeof(payload)) {
    sendText(payload, written);
  }
}

void AchaemenidWebSocketClient::reportRuleEvent(const CloudRuleEventRequestEvent& event) {
  if (!isNetworkAvailable()) return;
  char payload[1024];
  size_t written = 0;

  if (event.isAnalogRange) {
    written = uniuno::fmt_util::format_bounded(
        payload, sizeof(payload),
        FMT_COMPILE("{{\"type\":\"rule_event\",\"trigger\":\"analog_range\",\"pin\":{},"
                    "\"state\":{},\"value\":{},\"resolution\":{},\"rangeId\":{},"
                    "\"edge\":\"{}\",\"hasLocalConditions\":{},\"conditionsPassed\":{}}}"),
        event.pin, event.state ? "true" : "false", static_cast<int>(event.analogValue),
        static_cast<unsigned int>(event.resolution), static_cast<unsigned int>(event.rangeId),
        event.entering ? "enter" : "exit", event.hasLocalConditions ? "true" : "false",
        event.conditionsPassed ? "true" : "false");
  } else {
    written =
        uniuno::fmt_util::format_bounded(payload, sizeof(payload),
                                         FMT_COMPILE("{{\"type\":\"rule_event\",\"trigger\":\"digital\",\"pin\":{},"
                                                     "\"state\":{},\"workerActions\":["),
                                         event.pin, event.state ? "true" : "false");
    if (written >= sizeof(payload)) return;
    size_t offset = written;
    const uint8_t count =
        event.workerActionCount > MAX_RULE_ACTIONS_PER_SIDE ? MAX_RULE_ACTIONS_PER_SIDE : event.workerActionCount;
    for (uint8_t i = 0; i < count; ++i) {
      const CloudRuleActionResult& action = event.workerActions[i];
      const size_t appended = uniuno::fmt_util::format_bounded(
          payload + offset, sizeof(payload) - offset,
          FMT_COMPILE("{}{{\"index\":{},\"conditionsPassed\":{},\"hasLocalConditions\":{}}}"), i == 0 ? "" : ",",
          static_cast<unsigned int>(action.index), action.conditionsPassed ? "true" : "false",
          action.hasLocalConditions ? "true" : "false");
      if (appended >= sizeof(payload) - offset) return;
      offset += appended;
    }
    const size_t closing =
        uniuno::fmt_util::format_bounded(payload + offset, sizeof(payload) - offset, FMT_COMPILE("]}}"));
    if (closing >= sizeof(payload) - offset) return;
    offset += closing;
    written = offset;
  }

  if (written > 0 && written < sizeof(payload)) {
    sendText(payload, written);
  }
}

void AchaemenidWebSocketClient::begin(const String& serverUrl) {
  if (UNLIKELY((flags_.load(std::memory_order_acquire) & FLAG_RUNNING) != 0U)) return;

  config_.serverUrl = serverUrl.c_str();
  stopRequested_.store(false, std::memory_order_release);
  connected_.store(false, std::memory_order_release);
  pendingOpenSync_.store(false, std::memory_order_release);
  pendingSyncIsFirst_.store(false, std::memory_order_release);
  txRing_.clear();
  rxRing_.clear();

  lastPingTime_ = 0;
  lastConnectAttemptTime_ = 0;
  nextConnectAttemptTime_ = 0;
  hasConnectAttempted_ = false;
  consecutiveFailures_ = 0;

  uint8_t initialFlags = FLAG_RUNNING;
  if (WiFi.status() == WL_CONNECTED) {
    initialFlags |= FLAG_NETWORK;
  }
  flags_.store(initialFlags, std::memory_order_release);

  if (!usesExternalWorker_ && workerTaskHandle_.load(std::memory_order_acquire) == nullptr) {
    TaskHandle_t handle = nullptr;
    const BaseType_t taskResult =
        xTaskCreatePinnedToCore(AchaemenidWebSocketClient::workerTask, "wsIo", WS_CONNECT_TASK_STACK, this,
                                WS_CONNECT_TASK_PRIO, &handle, WS_CONNECT_TASK_CORE);
    if (LIKELY(taskResult == pdPASS && handle != nullptr)) {
      workerTaskHandle_.store(handle, std::memory_order_release);
    } else {
      flags_.fetch_and(static_cast<uint8_t>(~FLAG_RUNNING), std::memory_order_acq_rel);
      Serial.println("[WebSocket] Failed to create persistent wsIo worker task.");
    }
  } else {
    notifyWorker();
  }
}

void AchaemenidWebSocketClient::setNetworkAvailable(bool available) {
  if (available) {
    flags_.fetch_or(FLAG_NETWORK, std::memory_order_acq_rel);
  } else {
    flags_.fetch_and(static_cast<uint8_t>(~FLAG_NETWORK), std::memory_order_acq_rel);
  }
  notifyWorker();
}

void AchaemenidWebSocketClient::stop() {
  flags_.fetch_and(static_cast<uint8_t>(~FLAG_RUNNING), std::memory_order_acq_rel);
  stopRequested_.store(true, std::memory_order_release);
  pendingOpenSync_.store(false, std::memory_order_release);
  notifyWorker();
}

void AchaemenidWebSocketClient::closeClientOnWorker() {
  connected_.store(false, std::memory_order_release);
  pendingOpenSync_.store(false, std::memory_order_release);
  unregisterSocketRxHook();
  if (client_ != nullptr) {
    client_->close();
    delete client_;
    client_ = nullptr;
  }
}

uint32_t AchaemenidWebSocketClient::stepCore0Io() {
  if (stopRequested_.load(std::memory_order_acquire)) {
    if (client_ != nullptr) {
      closeClientOnWorker();
    }
    return 250U;
  }

  const uint8_t curFlags = flags_.load(std::memory_order_acquire);
  if ((curFlags & FLAGS_CAN_POLL) != FLAGS_CAN_POLL) {
    if (client_ != nullptr) {
      closeClientOnWorker();
    }
    return 250U;
  }

  if (client_ != nullptr && client_->available()) {
    // 1. Drain outbound frames queued by Core 1
    while (txRing_.hasPending() && client_ != nullptr && client_->available()) {
      txRing_.pop([this](const uint8_t* data, size_t len) {
        if (client_ != nullptr && data != nullptr && len > 0U) {
          client_->send(reinterpret_cast<const char*>(data), len);
        }
      });
    }

    // 2. Poll incoming frames (pushed to rxRing_ via onMessageCallback)
    if (client_ != nullptr && client_->available()) {
      client_->poll();
    }

    // 3. Keepalive ping every 45s
    if (client_ != nullptr && client_->available()) {
      const unsigned long now = millis();
      if (UNLIKELY(uniuno::asm_opt::is_timer_expired(now, lastPingTime_ + WS_PING_INTERVAL_MS))) {
        client_->ping();
        lastPingTime_ = now;
      }
    }

    // 4. Handle connection drop detected during send/poll/ping
    if (client_ != nullptr && !client_->available()) {
      closeClientOnWorker();
      lastConnectAttemptTime_ = millis();
      hasConnectAttempted_ = true;
      nextConnectAttemptTime_ = lastConnectAttemptTime_ + WS_RETRY_DELAY_MS;
      return 50U;
    }

    if (txRing_.hasPending()) {
      return 0U;
    }
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
    return 250U;
#else
    return WS_CLIENT_POLL_INTERVAL_MS;
#endif
  }

  // Disconnected while FLAGS_CAN_POLL is active
  if (client_ != nullptr) {
    closeClientOnWorker();
  }

  const unsigned long now = millis();
  if (hasConnectAttempted_ && !uniuno::asm_opt::is_timer_expired(now, nextConnectAttemptTime_)) {
    return 50U;
  }

  if (externalTlsBusy_ != nullptr && externalTlsBusy_()) {
    return 50U;
  }

  if (!RadioCoordinator::instance().tryAcquireTls(RadioCoordinator::TlsOwner::WebSocket)) {
    return 50U;
  }

  // Safe to clear txRing_ while connected_ == false (Core 1 sendText() does not push while disconnected)
  txRing_.clear();
  flags_.fetch_or(FLAG_CONNECTING, std::memory_order_acq_rel);
  doConnect();
  flags_.fetch_and(static_cast<uint8_t>(~FLAG_CONNECTING), std::memory_order_acq_rel);
  RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::WebSocket);
  return connected_.load(std::memory_order_acquire) ? 0U : 50U;
}

void AchaemenidWebSocketClient::workerTask(void* param) {
  auto* self = static_cast<AchaemenidWebSocketClient*>(param);
  if (self != nullptr) {
    self->runWorkerLoop();
    self->workerTaskHandle_.store(nullptr, std::memory_order_release);
  }
  vTaskDelete(nullptr);
}

void AchaemenidWebSocketClient::runWorkerLoop() {
  while (!stopRequested_.load(std::memory_order_acquire)) {
    const uint32_t sleepMs = stepCore0Io();
    if (sleepMs > 0U && !stopRequested_.load(std::memory_order_acquire)) {
      ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(sleepMs));
    }
  }

  flags_.fetch_and(static_cast<uint8_t>(~FLAG_CONNECTING), std::memory_order_acq_rel);
  closeClientOnWorker();
}

void AchaemenidWebSocketClient::doConnect() {
  Serial.println("[WebSocket] [wsIo] Connecting to Cloudflare Worker...");

  closeClientOnWorker();

  auto secureClient = std::make_shared<InsecureEsp32TcpClient>();
  auto* newClient = new websockets::WebsocketsClient(secureClient);

  newClient->onMessage([this](const websockets::WebsocketsMessage& msg) { this->onMessageCallback(msg); });
  newClient->onEvent([this](websockets::WebsocketsEvent ev, const String& data) { this->onEventsCallback(ev, data); });

#ifdef ESP32
  uniuno::fmt_util::serialPrintf("[WebSocket] [wsIo] free8=%u, maxAlloc8=%u (internal=%lu)\n",
                                 static_cast<unsigned>(heap_caps_get_free_size(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned>(heap_caps_get_largest_free_block(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned long>(ESP.getFreeHeap()));
#endif

  pendingOpenSync_.store(false, std::memory_order_release);
  bool connected = false;
  if (config_.isValid()) {
    uniuno::fmt_util::serialPrintf("[WebSocket] [wsIo] Connecting to configured URL: %s\n", config_.serverUrl.c_str());
    ParsedWssUrl parsed{};
    if (parseWssUrl(config_.serverUrl.c_str(), parsed)) {
      // Use 3-arg connect() so WebsocketsClient preserves InsecureEsp32TcpClient
      // instead of calling upgradeToSecuredConnection() and overwriting it.
      connected = newClient->connect(parsed.host, parsed.port, parsed.path);
    } else {
      connected = newClient->connect(config_.serverUrl.c_str());
    }
  } else {
    Serial.println("[WebSocket] [wsIo] Fallback: Connecting to default apii.agkalaa.ir");
    connected = newClient->connect("apii.agkalaa.ir", 443, "/ws");
  }

  lastConnectAttemptTime_ = millis();
  hasConnectAttempted_ = true;

  if (LIKELY(connected)) {
    // Strict publish order so Core 1 never sees pendingOpenSync_ before connected_ == true.
    client_ = newClient;
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
    const int wsFd = client_->getSocket();
    if (wsFd >= 0) {
      lwip_register_sock_rx_hook(wsFd, &AchaemenidWebSocketClient::onLwipSocketRx, this);
      registeredHookFd_ = wsFd;
    }
#endif
    connected_.store(true, std::memory_order_release);

    const bool isFirst = firstConnection_.exchange(false, std::memory_order_acq_rel);
    if (isFirst) {
      Serial.println("[WebSocket] [wsIo] Connection Opened (First). Queuing config and states request...");
    } else {
      Serial.println("[WebSocket] [wsIo] Connection Reopened. Queuing config and state sync...");
    }
    pendingSyncIsFirst_.store(isFirst, std::memory_order_release);
    pendingOpenSync_.store(true, std::memory_order_release);
    core1TaskHandle_.wake();

    consecutiveFailures_ = 0;
    nextConnectAttemptTime_ = 0;
    lastPingTime_ = lastConnectAttemptTime_;
#ifdef ESP32
    uniuno::fmt_util::serialPrintf("[WebSocket] [wsIo] Post-connect: free8=%u maxAlloc8=%u stackHWM=%lu\n",
                                   static_cast<unsigned>(heap_caps_get_free_size(MALLOC_CAP_8BIT)),
                                   static_cast<unsigned>(heap_caps_get_largest_free_block(MALLOC_CAP_8BIT)),
                                   static_cast<unsigned long>(uxTaskGetStackHighWaterMark(nullptr)));
#endif
  } else {
    // Release failed TLS/WebSocket client immediately so its heap is free before next retry.
    newClient->close();
    delete newClient;
    if (consecutiveFailures_ < 255) ++consecutiveFailures_;
    const unsigned long retryDelay =
        consecutiveFailures_ >= WS_MAX_FAST_RETRIES ? WS_RETRY_DELAY_AFTER_MAX_FAILURES_MS : WS_RETRY_DELAY_MS;
    nextConnectAttemptTime_ = lastConnectAttemptTime_ + retryDelay;
    uniuno::fmt_util::serialPrintf(
        "[WebSocket] [wsIo] Connection failed (%u consecutive failures). Next retry in %lu ms.\n",
        static_cast<unsigned int>(consecutiveFailures_), retryDelay);
  }
}

/**
 * @brief Zero-blocking Core 1 loop: dispatches pending open-sync on Core 1 and drains
 *        lock-free RX ring frames directly into WsClientParser::parseRaw().
 */
HOT_PATH void AchaemenidWebSocketClient::loop() {
  if (UNLIKELY((flags_.load(std::memory_order_acquire) & FLAG_RUNNING) == 0U)) return;

  if (UNLIKELY(pendingOpenSync_.exchange(false, std::memory_order_acq_rel))) {
    if (pendingSyncIsFirst_.load(std::memory_order_acquire)) {
      Serial.println("[WebSocket] Sending initial state & config request...");
      sendText("{\"type\":\"get_all_states\"}");
    } else {
      Serial.println("[WebSocket] Sending reconnect state sync & config request...");
      sendText(stateProvider_ ? stateProvider_() : "{}");
    }
    requestConfig();
  }

  if (UNLIKELY(rxRing_.hasPending())) {
    rxRing_.drain([this](const uint8_t* frame, size_t frameLen) {
      if (UNLIKELY(frame == nullptr || frameLen <= 1U)) return;
      const bool isBinary = (frame[0] != 0U);
      const char* payload = reinterpret_cast<const char*>(frame + 1U);
      const size_t payloadLen = frameLen - 1U;
      parser_.parseRaw(payload, payloadLen, isBinary);
    });
  }
}

void AchaemenidWebSocketClient::onMessageCallback(const websockets::WebsocketsMessage& message) {
  const char* raw = message.c_str();
  const size_t len = message.length();
  if (UNLIKELY(raw == nullptr || len == 0U)) return;

  const uint8_t typePrefix = message.isBinary() ? 0x01U : 0x00U;
  if (LIKELY(rxRing_.pushPrefixed(typePrefix, reinterpret_cast<const uint8_t*>(raw), len))) {
    core1TaskHandle_.wake();
  } else {
    uniuno::fmt_util::serialPrintf("[WebSocket] RX ring full; dropped %u-byte %s frame (total dropped=%lu)\n",
                                   static_cast<unsigned>(len), message.isBinary() ? "binary" : "text",
                                   static_cast<unsigned long>(rxRing_.droppedCount()));
  }
}

void AchaemenidWebSocketClient::onEventsCallback(websockets::WebsocketsEvent event, const String& /*data*/) {
  if (event == websockets::WebsocketsEvent::ConnectionClosed) {
    connected_.store(false, std::memory_order_release);
    pendingOpenSync_.store(false, std::memory_order_release);
    Serial.println("[WebSocket] Connection Closed");
  }
}

} // namespace uniuno
