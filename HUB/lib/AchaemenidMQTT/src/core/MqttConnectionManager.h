#pragma once

#include <WiFi.h>
#include <atomic>
#include <cstdint>

namespace uniuno {

class AchaemenidMQTT; // Forward declaration

/**
 * @brief Handles MQTT reconnection logic and exponential backoff on Core 1.
 *
 * Uses lock-free atomic scheduling fields instead of Ticker (esp_timer on Core 0)
 * so connect() is always driven from loopTask on Core 1 and reconnects are never
 * lost during transient Wi-Fi drops.
 */
class MqttConnectionManager {
public:
  explicit MqttConnectionManager(AchaemenidMQTT* mqttClient);

  void onConnect();
  void onDisconnect();
  void resetRetries();
  void cancelReconnect();
  void scheduleImmediateReconnect(float delaySeconds = 0.15F);
  void scheduleRetryDelay(float delaySeconds);

  /// Polled on Core 1 by AchaemenidMQTT::loop().
  void poll(uint32_t nowMs);
  bool isRetryScheduled() const { return _retryPending.load(std::memory_order_acquire); }
  uint32_t getRemainingRetryDelayMs(uint32_t nowMs) const;

private:
  AchaemenidMQTT* _mqttClient;
  std::atomic<uint32_t> _nextRetryMs{0};
  std::atomic<uint8_t> _reconnectRetries{0};
  std::atomic<bool> _retryPending{false};
};

} // namespace uniuno
