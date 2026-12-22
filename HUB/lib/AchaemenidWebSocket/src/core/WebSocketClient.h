#pragma once

#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <ArduinoWebsockets.h>
#include <Events/IEventDispatcher.h>
#include <Core/Async/Executor.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/FramedSpscRing.h>
#include <AppEvents.h>
#include <atomic>
#include <cstdint>
#include "WebSocketConfig.h"
#include "../parsers/WsClientParser.h"

namespace uniuno {

/**
 * @brief Manages secure TLS WebSocket connection to Cloudflare Worker via a persistent Core 0 worker task.
 *        Core 1 communicates strictly through lock-free SPSC ring buffers and std::atomic flags (zero-blocking).
 */
class AchaemenidWebSocketClient {
public:
  static constexpr uint8_t FLAG_RUNNING = 0x01;
  static constexpr uint8_t FLAG_NETWORK = 0x02;
  static constexpr uint8_t FLAG_CONNECTING = 0x04;
  static constexpr uint8_t FLAGS_CAN_POLL = FLAG_RUNNING | FLAG_NETWORK;

  AchaemenidWebSocketClient(IEventDispatcher* dispatcher, StateProvider stateProvider);
  ~AchaemenidWebSocketClient();
  AchaemenidWebSocketClient(const AchaemenidWebSocketClient&) = delete;
  AchaemenidWebSocketClient& operator=(const AchaemenidWebSocketClient&) = delete;

  using TlsBusyCheck = bool (*)();

  void begin(const String& serverUrl);
  void stop();
  void sendText(const char* payload, size_t len);
  void sendText(const char* payload);
  void sendText(const String& payload);
  void requestConfig();
  void syncPinState(int pin, bool state, int16_t analogValue = -1, uint8_t resolution = 0);
  void reportRuleEvent(const CloudRuleEventRequestEvent& event);
  void setExternalTlsBusyCheck(TlsBusyCheck fn) { externalTlsBusy_ = fn; }
  bool isConnecting() const { return (flags_.load(std::memory_order_acquire) & FLAG_CONNECTING) != 0U; }

  void setNetworkAvailable(bool available);
  FORCE_INLINE bool isNetworkAvailable() const { return (flags_.load(std::memory_order_acquire) & FLAG_NETWORK) != 0U; }

  /// Attach Core 1 Executor for 100% event-driven RX/open-sync dispatch (0% idle CPU on Core 1).
  void attachExecutor(Executor* executor);

  /// Attach shared Core 0 network worker task (avoids creating a dedicated `wsIo` task).
  void attachCore0Worker(TaskHandle_t workerHandle);

  /// Run one non-blocking Core 0 I/O step; returns suggested max sleep ms before next poll.
  static uint32_t core0StepThunk(void* ctx);
  uint32_t stepCore0Io();

  HOT_PATH void loop();

private:
  static AsyncState core1TaskThunk(void* ctx);
  static void onLwipSocketRx(int fd, void* ctx);
  void onMessageCallback(const websockets::WebsocketsMessage& message);
  void onEventsCallback(websockets::WebsocketsEvent event, const String& data);

  void notifyWorker();
  void closeClientOnWorker();
  void unregisterSocketRxHook();
  static void workerTask(void* param);
  void runWorkerLoop();
  void doConnect();

  websockets::WebsocketsClient* client_ = nullptr;
  WebSocketConfig config_;

  std::atomic<uint8_t> flags_{0U};
  std::atomic<bool> firstConnection_{true};
  std::atomic<bool> pendingOpenSync_{false};
  std::atomic<bool> pendingSyncIsFirst_{false};
  std::atomic<bool> connected_{false};
  std::atomic<bool> stopRequested_{false};
  std::atomic<TaskHandle_t> workerTaskHandle_{nullptr};
  bool usesExternalWorker_ = false;
  int registeredHookFd_ = -1;
  TlsBusyCheck externalTlsBusy_ = nullptr;

  unsigned long lastPingTime_ = 0;
  unsigned long lastConnectAttemptTime_ = 0;
  unsigned long nextConnectAttemptTime_ = 0;
  uint8_t consecutiveFailures_ = 0;
  bool hasConnectAttempted_ = false;
  FramedSpscRing<WS_TX_RING_BYTES> txRing_;
  FramedSpscRing<WS_RX_RING_BYTES> rxRing_;
  TaskHandle core1TaskHandle_;
  IEventDispatcher* dispatcher_;
  StateProvider stateProvider_;
  WsClientParser parser_;
};

} // namespace uniuno
