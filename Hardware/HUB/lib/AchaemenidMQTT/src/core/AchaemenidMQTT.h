#pragma once

#include <Arduino.h>
#include <ProjectConfig.h>
#ifdef UNIUNO_NATIVE_TEST
#include <AsyncMqttClient.h>
#else
#include <espMqttClient.h>
#endif
#include <Core/Async/Executor.h>
#include <Events/EventDispatcher.h>
#include <AppEvents.h>
#include <Optimization/FastFunction.h>
#include <Optimization/FramedSpscRing.h>
#include <atomic>
#include <cstdint>
#ifdef ESP32
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#endif
#include "MqttConfig.h"
#include "MqttConnectionManager.h"

namespace uniuno {

#ifndef UNIUNO_NATIVE_TEST
/**
 * @brief Exposes the underlying socket descriptor and disables espMqttClient's internal task
 *        so MQTT shares the single unified Core 0 `netIo` task with Cloud WebSocket.
 */
class HubMqttClientSecure final : public espMqttClientSecure {
public:
  HubMqttClientSecure() : espMqttClientSecure(espMqttClientTypes::UseInternalTask::NO) {
    _client.client.setHandshakeTimeout(10);
    _client.client.setTimeout(2000);
  }
  int getSocketFd() const { return _client.client.fd(); }
};
#endif

class AchaemenidMQTT {
public:
  using MessageCallback =
      uniuno::FastFunction<void(const uint8_t* payload, size_t length), ACHAEMENID_CALLBACK_SBO_BYTES>;

  using TlsBusyCheck = bool (*)();

  AchaemenidMQTT();
  ~AchaemenidMQTT();

  void begin(const char* server, uint16_t port, const char* baseTopic, uint8_t qos, const char* user,
             const char* password);
  void begin(const String& server, uint16_t port, const String& baseTopic, uint8_t qos, const String& user,
             const String& password);
  void connect();
  void disconnect(bool force = false);
  bool isConnected() const { return _mqttClient.connected(); }
  bool isConnecting() const { return _connecting.load(std::memory_order_acquire); }
  void setExternalTlsBusyCheck(TlsBusyCheck fn) { _externalTlsBusy = fn; }

  /// Attach Core 1 Executor for 100% event-driven RX drain and zero-idle-CPU reconnect supervision.
  void attachExecutor(Executor* executor);

  /// Attach EventBus v2 so MQTT health supervision sleeps at 0% CPU while Wi-Fi is down
  /// and wakes immediately via Tier-1 zero-closure NetworkStatusEvent delivery.
  void attachEventBus(EventDispatcher* eventBus);

#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
  /// Attach unified Core 0 network worker task (replaces espMqttClient's internal 5 KB task).
  void attachCore0Worker(TaskHandle_t workerHandle);

  /// Run one Core 0 I/O step for MQTT; returns suggested max sleep ms before next poll.
  static uint32_t core0StepThunk(void* ctx);
  uint32_t stepCore0Io();
#endif

  /// Core 1 self-healing & reconnect polling (50ms CCOUNT-throttled fast gate).
  HOT_PATH void loop();

  /// ~2-cycle IRAM-safe check for commands queued from Core 0 (AsyncTCP) to Core 1 (loopTask).
  HOT_PATH FORCE_INLINE bool hasPendingCommands() const { return _rxRing.hasPending(); }

  /// Consumer-side (Core 1): drain queued MQTT commands in FIFO order with zero heap allocations.
  HOT_PATH void processQueue();

  /// Producer-side helper: push a raw command frame into the lock-free SPSC ring.
  HOT_PATH bool enqueueCommand(const uint8_t* payload, size_t length) {
    const bool pushed = _rxRing.push(payload, length);
    if (LIKELY(pushed)) {
      _rxTaskHandle.wake();
    }
    return pushed;
  }

  uint32_t getDroppedCommandCount() const { return _rxRing.droppedCount(); }

  String getBaseTopic() const { return String(_config->baseTopic.c_str()); }
  const char* getBaseTopicCStr() const { return _config->baseTopic.c_str(); }
  const char* getStateTopicCStr() const { return _config->stateTopic.c_str(); }

  bool publish(const char* topic, const uint8_t* payload, size_t length, bool retained = false);
  bool publish(const char* topic, const char* payload, bool retained = false);
  bool publish(const String& topic, const uint8_t* payload, size_t length, bool retained = false);
  bool publish(const String& topic, const String& payload, bool retained = false);
  bool publishState(const char* payload, size_t length, bool retained = false);
  bool publishState(const char* payload, bool retained = false);

  void setCallback(MessageCallback callback);
  void subscribe(const char* topic);
  void subscribe(const String& topic);

#ifdef UNIUNO_NATIVE_TEST
  AsyncMqttClient& testMqttClient() { return _mqttClient; }
  const MqttConfig& testConfig() const { return *_config; }
  bool testHasPendingReconfigureReconnect() const { return _reconnectAfterDisconnect.load(std::memory_order_acquire); }
#endif

private:
#ifdef UNIUNO_NATIVE_TEST
  AsyncMqttClient _mqttClient;
#else
  HubMqttClientSecure _mqttClient;
  std::atomic<TaskHandle_t> _core0WorkerHandle{nullptr};
  std::atomic<bool> _core0Dirty{false};
  int _lastHookFd = -1;
  uint32_t _lastCore0IoMs = 0;
#endif
  // Cold config strings live in PSRAM on ESP32-S3 (saves ~580 B internal .bss, 0 hot-path impact).
  MqttConfig* _config = nullptr;
  MqttConnectionManager _connManager;
  MessageCallback _messageCallback;
  static constexpr size_t MAX_COMMAND_PAYLOAD = 1536;
  // Lazy-allocated in PSRAM only if a fragmented multi-segment MQTT frame arrives (saves 1,536 B internal SRAM).
  uint8_t* _messageBuffer = nullptr;
  uniuno::FramedSpscRing<ACHAEMENID_MQTT_RX_RING_BYTES> _rxRing;
  size_t _messageTotal = 0;
  size_t _messageReceived = 0;
  bool _configured = false;
  std::atomic<bool> _reconnectAfterDisconnect{false};
  std::atomic<bool> _subscribed{false};
  std::atomic<bool> _connecting{false};
  std::atomic<uint32_t> _connectStartMs{0};
  uint32_t _lastLoopGateCycle = 0;
  TlsBusyCheck _externalTlsBusy = nullptr;
  TaskHandle _rxTaskHandle;
  TaskHandle _healthTaskHandle;
  ScopedEventSubscription _networkSub;
  bool _eventBusAttached = false;
#ifndef UNIUNO_NATIVE_TEST
  uint32_t _tlsFirstAttemptMs = 0;
  bool _tlsInsecureFallbackApplied = false;
  bool _tlsInsecureLoggedForUnsyncedClock = false;
#endif

  static AsyncState _rxTaskThunk(void* ctx);
  static AsyncState _healthTaskThunk(void* ctx);
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
  static void _onLwipSocketRx(int fd, void* ctx);
  void _syncSocketRxHook();
  void _unregisterSocketRxHook();
  void _wakeCore0Worker() noexcept;
#endif
  void _onNetworkStatus(const NetworkStatusEvent* evt);
  void _pollHealthStep();
  void _onMqttConnect(bool sessionPresent);
  void _onMqttDisconnect(const char* reason = nullptr);
  void _onMqttSubscribe(uint16_t packetId, bool rejected, const char* grantedLabel);
  void _onMqttMessage(const char* topic, const uint8_t* payload, size_t len, size_t index, size_t total);
};

} // namespace uniuno
