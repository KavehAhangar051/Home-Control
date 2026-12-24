#include "MqttConnectionManager.h"
#include <Utilities/modern_format.h>
#include "AchaemenidMQTT.h"
#include <NetworkConfigHelper.h>
#include <Arduino.h>

namespace uniuno {

namespace {

uint32_t delaySecondsToMs(float delaySeconds) {
  if (delaySeconds <= 0.0F) {
    return 0U;
  }
  return static_cast<uint32_t>(delaySeconds * 1000.0F);
}

} // namespace

MqttConnectionManager::MqttConnectionManager(AchaemenidMQTT* mqttClient) : _mqttClient(mqttClient) {}

void MqttConnectionManager::onConnect() {
  _reconnectRetries.store(0U, std::memory_order_release);
  _retryPending.store(false, std::memory_order_release);
}

void MqttConnectionManager::onDisconnect() {
  uint8_t retries = _reconnectRetries.load(std::memory_order_acquire);
  if (retries < 255U) {
    ++retries;
    _reconnectRetries.store(retries, std::memory_order_release);
  }

  const uint32_t delayMs = net_config::computeMqttReconnectDelayMs(retries);
  const float delaySeconds = static_cast<float>(delayMs) / 1000.0F;
  uniuno::fmt_util::serialPrintf("[MQTT] Reconnecting in %.0fs (attempt %u)...\n", delaySeconds,
                                 static_cast<unsigned int>(retries));

  _nextRetryMs.store(static_cast<uint32_t>(millis()) + delayMs, std::memory_order_release);
  _retryPending.store(true, std::memory_order_release);
}

void MqttConnectionManager::resetRetries() {
  _reconnectRetries.store(0U, std::memory_order_release);
}

void MqttConnectionManager::cancelReconnect() {
  _retryPending.store(false, std::memory_order_release);
}

void MqttConnectionManager::scheduleImmediateReconnect(float delaySeconds) {
  _reconnectRetries.store(0U, std::memory_order_release);
  _nextRetryMs.store(static_cast<uint32_t>(millis()) + delaySecondsToMs(delaySeconds), std::memory_order_release);
  _retryPending.store(true, std::memory_order_release);
}

void MqttConnectionManager::scheduleRetryDelay(float delaySeconds) {
  _nextRetryMs.store(static_cast<uint32_t>(millis()) + delaySecondsToMs(delaySeconds), std::memory_order_release);
  _retryPending.store(true, std::memory_order_release);
}

void MqttConnectionManager::poll(uint32_t nowMs) {
  if (!_retryPending.load(std::memory_order_acquire)) {
    return;
  }

  const uint32_t nextMs = _nextRetryMs.load(std::memory_order_acquire);
  if (static_cast<int32_t>(nowMs - nextMs) < 0) {
    return;
  }

  if (WiFi.status() != WL_CONNECTED) {
    _nextRetryMs.store(nowMs + 1000U, std::memory_order_release);
    return;
  }

  _retryPending.store(false, std::memory_order_release);
  if (_mqttClient != nullptr) {
    _mqttClient->connect();
  }
}

uint32_t MqttConnectionManager::getRemainingRetryDelayMs(uint32_t nowMs) const {
  if (!_retryPending.load(std::memory_order_acquire)) {
    return 0U;
  }
  const uint32_t nextMs = _nextRetryMs.load(std::memory_order_acquire);
  const int32_t remaining = static_cast<int32_t>(nextMs - nowMs);
  return remaining > 0 ? static_cast<uint32_t>(remaining) : 0U;
}

} // namespace uniuno
