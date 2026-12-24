#include "AchaemenidMQTT.h"
#include <NetworkConfigHelper.h>
#include <RadioCoordinator.h>
#include <Utilities/SystemDiagnostics.h>
#include <Utilities/fmt_arduino.h>
#include <Utilities/logging.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/PsramAlloc.h>
#include <Timer/Optimization/TimerAsm.h>
#include <WiFi.h>
#ifndef UNIUNO_NATIVE_TEST
#include "MqttRootCA.h"
#endif
#include <cstdio>
#include <cstring>
#include <ctime>
#ifdef ESP32
#include <esp_heap_caps.h>
#include <esp_system.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#if !defined(UNIUNO_NATIVE_TEST) && defined(__has_include) && __has_include(<lwip_sock_rx_hook.h>)
#include <lwip_sock_rx_hook.h>
#endif
#endif

namespace uniuno {

AchaemenidMQTT::AchaemenidMQTT() : _config(uniuno::psramNew<MqttConfig>()), _connManager(this) {
  String mac = WiFi.macAddress();
  mac.replace(":", "");
  char cidBuf[32];
  uniuno::fmt_util::format_bounded(cidBuf, sizeof(cidBuf), FMT_COMPILE("ESP32-{}"), mac);
  if (_config != nullptr) {
    _config->clientId = cidBuf;
  }

#ifndef UNIUNO_NATIVE_TEST
  _mqttClient.setCACert(MQTTY_ROOT_CA);
#endif
  _mqttClient.onConnect([this](bool sessionPresent) { this->_onMqttConnect(sessionPresent); });
#ifdef UNIUNO_NATIVE_TEST
  _mqttClient.onDisconnect([this](AsyncMqttClientDisconnectReason) { this->_onMqttDisconnect(); });
  _mqttClient.onMessage(
      [this](char* topic, char* payload, AsyncMqttClientMessageProperties, size_t len, size_t index, size_t total) {
        this->_onMqttMessage(topic, reinterpret_cast<const uint8_t*>(payload), len, index, total);
      });
#else
  _mqttClient.onDisconnect([this](espMqttClientTypes::DisconnectReason reason) {
    this->_onMqttDisconnect(espMqttClientTypes::disconnectReasonToString(reason));
  });
  _mqttClient.onSubscribe([this](uint16_t packetId, const espMqttClientTypes::SubscribeReturncode* returncodes,
                                 size_t len) {
    const bool rejected =
        (len == 0U || returncodes == nullptr || returncodes[0] == espMqttClientTypes::SubscribeReturncode::FAIL);
    const char* grantedLabel =
        (len > 0U && returncodes != nullptr) ? espMqttClientTypes::subscribeReturncodeToString(returncodes[0]) : "none";
    this->_onMqttSubscribe(packetId, rejected, grantedLabel);
  });
  _mqttClient.onMessage([this](const espMqttClientTypes::MessageProperties&, const char* topic, const uint8_t* payload,
                               size_t len, size_t index,
                               size_t total) { this->_onMqttMessage(topic, payload, len, index, total); });
#endif
}

AchaemenidMQTT::~AchaemenidMQTT() {
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
  _unregisterSocketRxHook();
#endif
  _rxTaskHandle.cancel();
  _healthTaskHandle.cancel();
  uniuno::psramFree(_messageBuffer);
  _messageBuffer = nullptr;
  uniuno::psramDelete(_config);
  _config = nullptr;
}

#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
void AchaemenidMQTT::attachCore0Worker(TaskHandle_t workerHandle) {
  _core0WorkerHandle.store(workerHandle, std::memory_order_release);
  _wakeCore0Worker();
}

void AchaemenidMQTT::_wakeCore0Worker() noexcept {
  _core0Dirty.store(true, std::memory_order_release);
  TaskHandle_t h = _core0WorkerHandle.load(std::memory_order_acquire);
  if (h != nullptr) {
    xTaskNotifyGive(h);
  }
}

IRAM_ATTR void AchaemenidMQTT::_onLwipSocketRx(int /*fd*/, void* ctx) {
  auto* self = static_cast<AchaemenidMQTT*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->_wakeCore0Worker();
  }
}

void AchaemenidMQTT::_unregisterSocketRxHook() {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
  if (_lastHookFd >= 0) {
    lwip_unregister_sock_rx_hook(_lastHookFd);
    _lastHookFd = -1;
  }
#endif
}

void AchaemenidMQTT::_syncSocketRxHook() {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
  const int curFd = _mqttClient.disconnected() ? -1 : _mqttClient.getSocketFd();
  if (curFd == _lastHookFd) return;
  if (_lastHookFd >= 0) {
    lwip_unregister_sock_rx_hook(_lastHookFd);
    _lastHookFd = -1;
  }
  if (curFd >= 0) {
    lwip_register_sock_rx_hook(curFd, &AchaemenidMQTT::_onLwipSocketRx, this);
    _lastHookFd = curFd;
  }
#endif
}

uint32_t AchaemenidMQTT::core0StepThunk(void* ctx) {
  auto* self = static_cast<AchaemenidMQTT*>(ctx);
  return (self != nullptr) ? self->stepCore0Io() : 250U;
}

uint32_t AchaemenidMQTT::stepCore0Io() {
  const bool dirty = _core0Dirty.exchange(false, std::memory_order_acq_rel);
  const bool isConnected = _mqttClient.connected();
  const bool isDisconnected = _mqttClient.disconnected();
  const bool isConnecting = _connecting.load(std::memory_order_acquire);

  if (isConnected) {
    RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
  }

  if (isDisconnected && !isConnecting && !dirty) {
    _unregisterSocketRxHook();
    RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
    return 250U;
  }

  const uint32_t nowMs = static_cast<uint32_t>(millis());
  const bool periodicDue = (static_cast<uint32_t>(nowMs - _lastCore0IoMs) >= 250U);
  const bool hasOutbox = (_mqttClient.queueSize() > 0U);

  if (!dirty && !isConnecting && !hasOutbox && !periodicDue && isConnected) {
    _syncSocketRxHook();
    return 250U;
  }

  // Acquire exclusive TLS ownership before initiating a handshake inside espMqttClient::loop().
  if (!isConnected && isConnecting && !RadioCoordinator::instance().tryAcquireTls(RadioCoordinator::TlsOwner::Mqtt)) {
    return 50U;
  }

  _lastCore0IoMs = nowMs;
  _mqttClient.loop();
  _syncSocketRxHook();

  if (_mqttClient.connected() || _mqttClient.disconnected()) {
    RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
  }
  if (_mqttClient.queueSize() > 0U) {
    return 10U;
  }
  return _mqttClient.connected() ? 250U : 25U;
}
#endif

void AchaemenidMQTT::attachExecutor(Executor* executor) {
  _rxTaskHandle.cancel();
  _healthTaskHandle.cancel();
  if (executor == nullptr) return;

  _rxTaskHandle = executor->executeRawEventDriven(&AchaemenidMQTT::_rxTaskThunk, this, TaskPriority::Normal);
  _healthTaskHandle =
      executor->executeRawEventDriven(&AchaemenidMQTT::_healthTaskThunk, this, TaskPriority::Background);

  if (_rxRing.hasPending()) {
    _rxTaskHandle.wake();
  }
  if (_configured && !_mqttClient.connected() && (!_eventBusAttached || WiFi.status() == WL_CONNECTED)) {
    _healthTaskHandle.wake();
  }
}

void AchaemenidMQTT::attachEventBus(EventDispatcher* eventBus) {
  _networkSub.unsubscribe();
  _eventBusAttached = false;
  if (eventBus == nullptr) return;

  const uint32_t id = eventBus->on<NetworkStatusEvent, AchaemenidMQTT, &AchaemenidMQTT::_onNetworkStatus>(
      this, ListenerOptions(EventPriority::Normal));
  if (id != 0U) {
    _networkSub = ScopedEventSubscription(eventBus->makeHandle<NetworkStatusEvent>(id));
    _eventBusAttached = true;
    if (WiFi.status() != WL_CONNECTED) {
      _healthTaskHandle.sleep();
    }
  }
}

void AchaemenidMQTT::_onNetworkStatus(const NetworkStatusEvent* evt) {
  if (UNLIKELY(evt == nullptr)) return;
  if (evt->connected) {
    if (_configured && !_mqttClient.connected()) {
      _healthTaskHandle.wake();
    }
  } else {
    _connManager.cancelReconnect();
    _healthTaskHandle.sleep();
  }
}

AsyncState AchaemenidMQTT::_rxTaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidMQTT*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->processQueue();
    if (UNLIKELY(self->_rxRing.hasPending())) {
      self->_rxTaskHandle.wake();
    }
  }
  return AsyncState::Pending;
}

AsyncState AchaemenidMQTT::_healthTaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidMQTT*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->_pollHealthStep();
  }
  return AsyncState::Pending;
}

void AchaemenidMQTT::begin(const char* server, uint16_t port, const char* baseTopic, uint8_t qos, const char* user,
                           const char* password) {
  const char* safeServer = (server != nullptr) ? server : "";
  const char* safeBase = (baseTopic != nullptr) ? baseTopic : "";
  const char* safeUser = (user != nullptr) ? user : "";
  const char* safePass = (password != nullptr) ? password : "";

  char normalizedTopic[64] = {0};
  if (!net_config::normalizeMqttBaseTopic(safeBase, normalizedTopic, sizeof(normalizedTopic))) {
    net_config::copySafeString(normalizedTopic, sizeof(normalizedTopic), safeBase);
  }

  char topicBuf[80];
  MqttConfig nextConfig;
  if (_config == nullptr) return;
  nextConfig.clientId = _config->clientId;
  nextConfig.server = safeServer;
  nextConfig.port = static_cast<uint16_t>(net_config::sanitizeMqttPort(port));
  nextConfig.baseTopic = normalizedTopic;
  nextConfig.qos = static_cast<uint8_t>(net_config::sanitizeMqttQos(qos));
  nextConfig.user = safeUser;
  nextConfig.password = safePass;

  uniuno::fmt_util::format_bounded(topicBuf, sizeof(topicBuf), FMT_COMPILE("{}/Status"), normalizedTopic);
  nextConfig.willTopic = topicBuf;
  uniuno::fmt_util::format_bounded(topicBuf, sizeof(topicBuf), FMT_COMPILE("{}{}"), normalizedTopic,
                                   ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX);
  nextConfig.commandTopic = topicBuf;
  uniuno::fmt_util::format_bounded(topicBuf, sizeof(topicBuf), FMT_COMPILE("{}/State"), normalizedTopic);
  nextConfig.stateTopic = topicBuf;

  const bool configChanged = _configured && !_config->matchesConnectionParams(nextConfig);

  if (configChanged) {
    uniuno::fmt_util::serialPrintf("[MQTT] Configuration changed (%s:%u, topic=%s, qos=%u).\n",
                                   nextConfig.server.c_str(), static_cast<unsigned int>(nextConfig.port),
                                   nextConfig.baseTopic.c_str(), static_cast<unsigned int>(nextConfig.qos));
    _connManager.cancelReconnect();
    _connManager.resetRetries();
    _subscribed.store(false, std::memory_order_release);

    if (_mqttClient.connected()) {
      _reconnectAfterDisconnect.store(true, std::memory_order_release);
      const bool offlinePublished = publish(_config->willTopic.c_str(), "offline", true);
      if (!offlinePublished) {
        Serial.println("[MQTT] Retained offline status could not be queued; forcing disconnect to trigger LWT.");
      }
      _mqttClient.disconnect(!offlinePublished);
    }
  }

  *_config = nextConfig;
  _configured = true;

  _mqttClient.setServer(_config->server.c_str(), _config->port);
  _mqttClient.setClientId(_config->clientId.c_str());

  if (!_config->user.empty()) {
    _mqttClient.setCredentials(_config->user.c_str(), !_config->password.empty() ? _config->password.c_str() : nullptr);
  } else {
    _mqttClient.setCredentials(nullptr, nullptr);
  }

#ifdef UNIUNO_NATIVE_TEST
  _mqttClient.setWill(_config->willTopic.c_str(), _config->qos, true, "offline");
#else
  _mqttClient.setWill(_config->willTopic.c_str(), _config->qos, true, reinterpret_cast<const uint8_t*>("offline"),
                      sizeof("offline") - 1);
#endif
  _mqttClient.setKeepAlive(30);
  if (configChanged || !_mqttClient.connected()) {
    _healthTaskHandle.wake();
  }
}

void AchaemenidMQTT::begin(const String& server, uint16_t port, const String& baseTopic, uint8_t qos,
                           const String& user, const String& password) {
  begin(server.c_str(), port, baseTopic.c_str(), qos, user.c_str(), password.c_str());
}

void AchaemenidMQTT::connect() {
  if (WiFi.status() != WL_CONNECTED || _mqttClient.connected() ||
      _reconnectAfterDisconnect.load(std::memory_order_acquire)) {
    return;
  }
  if (!_config->isValid()) return;
  if (_connecting.load(std::memory_order_acquire)) return;

#ifndef UNIUNO_NATIVE_TEST
  if (_externalTlsBusy != nullptr && _externalTlsBusy()) {
    _connManager.scheduleRetryDelay(0.5F);
    _healthTaskHandle.wake();
    return;
  }
  if (!RadioCoordinator::instance().tryAcquireTls(RadioCoordinator::TlsOwner::Mqtt)) {
    _connManager.scheduleRetryDelay(0.5F);
    _healthTaskHandle.wake();
    return;
  }

  // Prefer CA validation once SNTP time is valid; if clock is still unsynchronized
  // (e.g. 1970 right after boot), avoid guaranteed -9984 failures while keeping TLS encrypted.
  // After 15s of failed CA attempts even with a synced clock, fall back permanently.
  const bool clockSynced = (std::time(nullptr) >= 1700000000L);
  if (!_tlsInsecureFallbackApplied) {
    if (clockSynced) {
      if (_tlsFirstAttemptMs == 0) _tlsFirstAttemptMs = millis();
      if (millis() - _tlsFirstAttemptMs >= 15000) {
        _mqttClient.setInsecure();
        _tlsInsecureFallbackApplied = true;
        Serial.println("[MQTT] TLS fallback enabled: encrypted transport without certificate verification.");
      } else {
        _mqttClient.setCACert(MQTTY_ROOT_CA);
      }
    } else {
      _mqttClient.setInsecure();
      if (!_tlsInsecureLoggedForUnsyncedClock) {
        _tlsInsecureLoggedForUnsyncedClock = true;
        Serial.println("[MQTT] System clock not synced yet; connecting over encrypted TLS without CA date check.");
      }
    }
  }
#endif
  uniuno::fmt_util::serialPrintf("[MQTT] Connecting to %s:%u (TLS)...\n", _config->server.c_str(),
                                 static_cast<unsigned int>(_config->port));
#ifdef ESP32
  uniuno::fmt_util::serialPrintf("[MQTT] Heap before TLS connect: free8=%u min8=%u maxAlloc8=%u (internal=%lu)\n",
                                 static_cast<unsigned>(heap_caps_get_free_size(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned>(heap_caps_get_minimum_free_size(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned>(heap_caps_get_largest_free_block(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned long>(ESP.getFreeHeap()));
#endif
  _connectStartMs.store(static_cast<uint32_t>(millis()), std::memory_order_relaxed);
  _connecting.store(true, std::memory_order_release);
#ifdef UNIUNO_NATIVE_TEST
  // AsyncMqttClient::connect() returns void; completion is reported by callbacks.
  _mqttClient.connect();
#else
  if (!_mqttClient.connect()) {
    if (_mqttClient.disconnected()) {
      _connecting.store(false, std::memory_order_release);
      RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
      _connManager.scheduleRetryDelay(2.0F);
    }
  } else {
    _wakeCore0Worker();
  }
  _healthTaskHandle.wake();
#endif
}

void AchaemenidMQTT::disconnect(bool force) {
  _connManager.cancelReconnect();
  _reconnectAfterDisconnect.store(false, std::memory_order_release);
  _subscribed.store(false, std::memory_order_release);
  _connecting.store(false, std::memory_order_release);
  if (_mqttClient.connected()) {
    if (!force && !publish(_config->willTopic.c_str(), "offline", true)) {
      Serial.println("[MQTT] Retained offline status could not be queued; forcing disconnect to trigger LWT.");
      force = true;
    }
    _mqttClient.disconnect(force);
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
    _wakeCore0Worker();
#endif
  }
#ifndef UNIUNO_NATIVE_TEST
  else if (force && !_mqttClient.disconnected()) {
    _mqttClient.disconnect(true);
    _wakeCore0Worker();
  }
  RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
#endif
}

void AchaemenidMQTT::_pollHealthStep() {
  if (LIKELY(_mqttClient.connected())) {
    // Connected: return without rescheduling so the health task sleeps at 0% CPU.
    return;
  }

  const uint32_t nowMs = static_cast<uint32_t>(millis());

  // Guard against a stalled handshake leaving _connecting stuck true forever.
  if (_connecting.load(std::memory_order_acquire)) {
    const uint32_t elapsedMs = nowMs - _connectStartMs.load(std::memory_order_relaxed);
#ifdef UNIUNO_NATIVE_TEST
    const bool isDisconnected = !_mqttClient.connected();
#else
    const bool isDisconnected = _mqttClient.disconnected();
#endif
    if (elapsedMs >= 20000U && isDisconnected) {
      Serial.println("[MQTT] Connect attempt timed out while disconnected; clearing connecting flag.");
      _connecting.store(false, std::memory_order_release);
#ifndef UNIUNO_NATIVE_TEST
      RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
#endif
    }
  }

  _connManager.poll(nowMs);

  // Self-Healing Guard: if configured and Wi-Fi is up, never remain idle-disconnected with no retry scheduled.
  const bool wifiConnected = (WiFi.status() == WL_CONNECTED);
  if (!wifiConnected) {
    // When EventBus is attached, sleep at 0% CPU until NetworkStatusEvent{true} wakes us!
    if (!_eventBusAttached && _healthTaskHandle.isValid()) {
      _healthTaskHandle.scheduleAfter(250U);
    }
    return;
  }

  if (_configured && !_mqttClient.connected() && !_connecting.load(std::memory_order_acquire) &&
      !_reconnectAfterDisconnect.load(std::memory_order_acquire) && !_connManager.isRetryScheduled()) {
    _connManager.scheduleRetryDelay(1.0F);
  }

  if (_healthTaskHandle.isValid() && !_mqttClient.connected()) {
    uint32_t nextDelayMs = 250U;
    if (_connManager.isRetryScheduled()) {
      const uint32_t remMs = _connManager.getRemainingRetryDelayMs(nowMs);
      nextDelayMs = (remMs == 0U) ? 50U : (remMs > 5000U ? 5000U : remMs);
    } else if (_connecting.load(std::memory_order_acquire)) {
      // TLS handshake in progress on Core 0: check timeout at 1 Hz instead of 20 Hz.
      nextDelayMs = 1000U;
    }
    _healthTaskHandle.scheduleAfter(nextDelayMs);
  }
}

HOT_PATH void AchaemenidMQTT::loop() {
  if (LIKELY(!uniuno::asm_opt::is_cycle_interval_elapsed(_lastLoopGateCycle, uniuno::asm_opt::ms_to_cycles(50)))) {
    return;
  }

  _pollHealthStep();
}

void AchaemenidMQTT::setCallback(MessageCallback callback) {
  _messageCallback = std::move(callback);
}

void AchaemenidMQTT::subscribe(const char* topic) {
  if (topic == nullptr) return;
  const bool topicChanged = (_config->commandTopic != topic);
  _config->commandTopic = topic;
  if (_mqttClient.connected() && !_reconnectAfterDisconnect.load(std::memory_order_acquire) &&
      (topicChanged || !_subscribed.load(std::memory_order_acquire))) {
#ifdef UNIUNO_NATIVE_TEST
    _mqttClient.subscribe(_config->commandTopic.c_str(), _config->qos);
    _subscribed.store(true, std::memory_order_release);
    uniuno::fmt_util::serialPrintf("[MQTT] Subscribed to topic: %s\n", _config->commandTopic.c_str());
#else
    const uint16_t packetId = _mqttClient.subscribe(_config->commandTopic.c_str(), _config->qos);
    if (packetId != 0U) {
      _subscribed.store(true, std::memory_order_release);
      _wakeCore0Worker();
      uniuno::fmt_util::serialPrintf("[MQTT] Subscribing to topic: %s (packetId=%u, qos=%u)\n",
                                     _config->commandTopic.c_str(), static_cast<unsigned>(packetId),
                                     static_cast<unsigned>(_config->qos));
    } else {
      _subscribed.store(false, std::memory_order_release);
      uniuno::fmt_util::serialPrintf("[MQTT] Failed to queue subscribe for topic: %s\n", _config->commandTopic.c_str());
    }
#endif
  }
}

void AchaemenidMQTT::subscribe(const String& topic) {
  subscribe(topic.c_str());
}

bool AchaemenidMQTT::publish(const char* topic, const uint8_t* payload, size_t length, bool retained) {
  if (LIKELY(topic != nullptr && _mqttClient.connected())) {
#ifdef UNIUNO_NATIVE_TEST
    const uint16_t packetId =
        _mqttClient.publish(topic, _config->qos, retained, reinterpret_cast<const char*>(payload), length);
#else
    const uint16_t packetId = _mqttClient.publish(topic, _config->qos, retained, payload, length);
    if (packetId != 0U) _wakeCore0Worker();
#endif
    return packetId != 0;
  }
  return false;
}

bool AchaemenidMQTT::publish(const char* topic, const char* payload, bool retained) {
  if (LIKELY(topic != nullptr && payload != nullptr && _mqttClient.connected())) {
#ifdef UNIUNO_NATIVE_TEST
    const uint16_t packetId = _mqttClient.publish(topic, _config->qos, retained, payload, std::strlen(payload));
#else
    const uint16_t packetId = _mqttClient.publish(topic, _config->qos, retained,
                                                  reinterpret_cast<const uint8_t*>(payload), std::strlen(payload));
    if (packetId != 0U) _wakeCore0Worker();
#endif
    return packetId != 0;
  }
  return false;
}

bool AchaemenidMQTT::publish(const String& topic, const uint8_t* payload, size_t length, bool retained) {
  return publish(topic.c_str(), payload, length, retained);
}

bool AchaemenidMQTT::publish(const String& topic, const String& payload, bool retained) {
  return publish(topic.c_str(), reinterpret_cast<const uint8_t*>(payload.c_str()), payload.length(), retained);
}

bool AchaemenidMQTT::publishState(const char* payload, size_t length, bool retained) {
  if (UNLIKELY(_config->stateTopic.empty() || payload == nullptr)) return false;
  return publish(_config->stateTopic.c_str(), reinterpret_cast<const uint8_t*>(payload), length, retained);
}

bool AchaemenidMQTT::publishState(const char* payload, bool retained) {
  if (UNLIKELY(payload == nullptr)) return false;
  return publishState(payload, std::strlen(payload), retained);
}

#ifdef ESP32
IRAM_ATTR
#endif
HOT_PATH void AchaemenidMQTT::processQueue() {
  if (UNLIKELY(!_messageCallback)) {
    _rxRing.clear();
    return;
  }
  _rxRing.drain([this](const uint8_t* payload, size_t length) { _messageCallback(payload, length); });
}

void AchaemenidMQTT::_onMqttConnect(bool sessionPresent) {
  _connecting.store(false, std::memory_order_release);
#ifndef UNIUNO_NATIVE_TEST
  _tlsFirstAttemptMs = 0;
  RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
#endif
  (void)sessionPresent;
  Serial.println("[MQTT] Connected to MQTT broker (TLS).");
#ifdef ESP32
  uniuno::fmt_util::serialPrintf("[MQTT] Heap after TLS handshake: free8=%u min8=%u maxAlloc8=%u stackHWM=%lu\n",
                                 static_cast<unsigned>(heap_caps_get_free_size(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned>(heap_caps_get_minimum_free_size(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned>(heap_caps_get_largest_free_block(MALLOC_CAP_8BIT)),
                                 static_cast<unsigned long>(uxTaskGetStackHighWaterMark(nullptr)));
#endif
  _reconnectAfterDisconnect.store(false, std::memory_order_release);
  _connManager.onConnect();

  IPAddress ip = WiFi.localIP();
#ifdef ESP32
  const char* resetReason = diagnostics::resetReasonToString(static_cast<int>(esp_reset_reason()));
  const uint32_t minFreeHeap = ESP.getMinFreeHeap();
#else
  const char* resetReason = "native";
  const uint32_t minFreeHeap = 0U;
#endif
  char onlinePayload[160];
  const size_t payloadLen = diagnostics::formatMqttOnlineStatusJson(onlinePayload, sizeof(onlinePayload), ip[0], ip[1],
                                                                    ip[2], ip[3], resetReason, minFreeHeap);
  const bool statusQueued =
      publish(_config->willTopic.c_str(), reinterpret_cast<const uint8_t*>(onlinePayload), payloadLen, true);
  if (!statusQueued) {
    Serial.println("[MQTT] Warning: Failed to queue online status publish.");
  }

  if (!_config->commandTopic.empty()) {
#ifdef UNIUNO_NATIVE_TEST
    _mqttClient.subscribe(_config->commandTopic.c_str(), _config->qos);
    _subscribed.store(true, std::memory_order_release);
    uniuno::fmt_util::serialPrintf("[MQTT] Subscribed to topic: %s\n", _config->commandTopic.c_str());
#else
    const uint16_t packetId = _mqttClient.subscribe(_config->commandTopic.c_str(), _config->qos);
    if (packetId != 0U) {
      _subscribed.store(true, std::memory_order_release);
      uniuno::fmt_util::serialPrintf("[MQTT] Subscribed to topic: %s (packetId=%u, qos=%u)\n",
                                     _config->commandTopic.c_str(), static_cast<unsigned>(packetId),
                                     static_cast<unsigned>(_config->qos));
    } else {
      _subscribed.store(false, std::memory_order_release);
      uniuno::fmt_util::serialPrintf("[MQTT] Failed to queue subscribe on connect: %s\n",
                                     _config->commandTopic.c_str());
    }
#endif
  }
}

void AchaemenidMQTT::_onMqttSubscribe(uint16_t packetId, bool rejected, const char* grantedLabel) {
  if (rejected) {
    _subscribed.store(false, std::memory_order_release);
    uniuno::fmt_util::serialPrintf("[MQTT] Subscribe REJECTED by broker (packetId=%u, topic=%s)\n",
                                   static_cast<unsigned>(packetId), _config->commandTopic.c_str());
  } else {
    uniuno::fmt_util::serialPrintf("[MQTT] Subscribe ACK (packetId=%u, topic=%s, %s)\n",
                                   static_cast<unsigned>(packetId), _config->commandTopic.c_str(),
                                   grantedLabel != nullptr ? grantedLabel : "ok");
  }
}

void AchaemenidMQTT::_onMqttDisconnect(const char* reason) {
  _connecting.store(false, std::memory_order_release);
  _subscribed.store(false, std::memory_order_release);
#ifndef UNIUNO_NATIVE_TEST
  RadioCoordinator::instance().releaseTls(RadioCoordinator::TlsOwner::Mqtt);
#endif
  if (_reconnectAfterDisconnect.exchange(false, std::memory_order_acq_rel)) {
    uniuno::fmt_util::serialPrintf("[MQTT] Disconnected for reconfiguration (%s); connecting with new settings...\n",
                                   reason != nullptr ? reason : "unknown");
    _connManager.scheduleImmediateReconnect(0.15F);
    _healthTaskHandle.wake();
    return;
  }
  uniuno::fmt_util::serialPrintf("[MQTT] Disconnected from MQTT (reason=%s).\n",
                                 reason != nullptr ? reason : "unknown");
  _connManager.onDisconnect();
  _healthTaskHandle.wake();
}

HOT_PATH void AchaemenidMQTT::_onMqttMessage(const char* /*topic*/, const uint8_t* payload, size_t len, size_t index,
                                             size_t total) {
  if (UNLIKELY(!_messageCallback || payload == nullptr || total == 0)) return;

  // Fast path: 99.9% of MQTT commands arrive in a single TCP segment (index == 0 && len == total).
  if (LIKELY(index == 0 && len == total && total <= MAX_COMMAND_PAYLOAD)) {
    const uint8_t* raw = payload;
#if ACHAEMENID_MQTT_DUAL_CORE_QUEUE
    if (LIKELY(_rxRing.push(raw, total))) {
      _rxTaskHandle.wake();
    } else {
      uniuno::fmt_util::serialPrintf("[MQTT] RX ring full; dropped %u-byte command (total dropped=%lu)\n",
                                     static_cast<unsigned>(total), static_cast<unsigned long>(_rxRing.droppedCount()));
    }
#else
    _messageCallback(raw, total);
#endif
    return;
  }

  if (index == 0) {
    _messageTotal = total;
    _messageReceived = 0;
  }

  if (UNLIKELY(total > MAX_COMMAND_PAYLOAD || total != _messageTotal || index != _messageReceived || index > total ||
               len > total - index)) {
    uniuno::fmt_util::serialPrintf("[MQTT] Dropped malformed/oversized command fragment (index=%u len=%u total=%u)\n",
                                   static_cast<unsigned>(index), static_cast<unsigned>(len),
                                   static_cast<unsigned>(total));
    _messageTotal = 0;
    _messageReceived = 0;
    return;
  }

  if (_messageBuffer == nullptr) {
    _messageBuffer = static_cast<uint8_t*>(uniuno::psramPreferMalloc(MAX_COMMAND_PAYLOAD));
    if (UNLIKELY(_messageBuffer == nullptr)) {
      _messageTotal = 0;
      _messageReceived = 0;
      return;
    }
  }

  memcpy(_messageBuffer + index, payload, len);
  _messageReceived += len;

  if (_messageReceived == _messageTotal) {
#if ACHAEMENID_MQTT_DUAL_CORE_QUEUE
    if (LIKELY(_rxRing.push(_messageBuffer, _messageTotal))) {
      _rxTaskHandle.wake();
    } else {
      uniuno::fmt_util::serialPrintf("[MQTT] RX ring full; dropped %u-byte reassembled command (total dropped=%lu)\n",
                                     static_cast<unsigned>(_messageTotal),
                                     static_cast<unsigned long>(_rxRing.droppedCount()));
    }
#else
    _messageCallback(_messageBuffer, _messageTotal);
#endif
    _messageTotal = 0;
    _messageReceived = 0;
  }
}

} // namespace uniuno
