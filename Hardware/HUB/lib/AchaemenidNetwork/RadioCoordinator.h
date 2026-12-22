#pragma once

#include <ProjectConfig.h>
#include <atomic>
#include <cstdint>

namespace uniuno {

/**
 * @brief Lightweight, zero-heap coordinator for the shared 2.4 GHz RF front-end on ESP32/ESP32-S3.
 *
 * Coordinates:
 *  - Exclusive atomic TLS handshake ownership across MQTT and Cloud WebSocket.
 *  - Dynamic esp_coex preference switching (prefer Wi-Fi at rest; balance during active BLE transfers).
 *  - Wi-Fi scan / channel / mode notifications to ESP-NOW without cross-core locking.
 */
class RadioCoordinator {
public:
  enum class TlsOwner : uint8_t { None = 0, Mqtt = 1, WebSocket = 2 };

  using ScanStateCallback = void (*)(bool scanning);
  using RadioChangeCallback = void (*)();

  static RadioCoordinator& instance();

  /// Register Wi-Fi event hooks once (idempotent). Safe to call before or after Wi-Fi starts.
  void init();

  /// Register optional callbacks for ESP-NOW pause/resume and channel/mode refresh (zero heap).
  void setEspNowHooks(ScanStateCallback scanCb, RadioChangeCallback radioChangeCb);

  /// Atomically claim exclusive TLS handshake ownership. Returns true if acquired (or already owned).
  bool tryAcquireTls(TlsOwner owner) noexcept;

  /// Release TLS handshake ownership if currently held by `owner`.
  void releaseTls(TlsOwner owner) noexcept;

  TlsOwner currentTlsOwner() const noexcept {
    return static_cast<TlsOwner>(tlsOwner_.load(std::memory_order_acquire));
  }

  bool isTlsBusy() const noexcept { return tlsOwner_.load(std::memory_order_acquire) != static_cast<uint8_t>(TlsOwner::None); }

  /// Update whether a BLE multi-chunk transfer is active so RF coexistence can temporarily balance.
  void setBleTransferActive(bool active);

  /// Update whether Wi-Fi is actively scanning channels (pauses ESP-NOW retries).
  void setWifiScanning(bool scanning);

  bool isWifiScanning() const noexcept { return wifiScanning_.load(std::memory_order_acquire); }

  /// Apply the safe Wi-Fi power-save policy for the active BLE coexistence configuration.
  void applyWifiSleepPolicy();

private:
  RadioCoordinator() = default;
  void updateCoexPreference();

  std::atomic<uint8_t> tlsOwner_{static_cast<uint8_t>(TlsOwner::None)};
  std::atomic<bool> bleTransferActive_{false};
  std::atomic<bool> wifiScanning_{false};
  std::atomic<bool> wifiDriverActive_{false};
  std::atomic<int8_t> lastCoexPref_{-1};
  ScanStateCallback scanCb_ = nullptr;
  RadioChangeCallback radioChangeCb_ = nullptr;
  bool initialized_ = false;
};

} // namespace uniuno

