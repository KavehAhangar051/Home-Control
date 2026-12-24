#include "RadioCoordinator.h"

#ifdef ESP32
#include <Utilities/logging.h>
#include <WiFi.h>
#include <esp_coexist.h>
#include <esp_err.h>
#include <esp_wifi.h>
#endif

namespace uniuno {

RadioCoordinator& RadioCoordinator::instance() {
  static RadioCoordinator s_instance;
  return s_instance;
}

void RadioCoordinator::init() {
  if (initialized_) return;
  initialized_ = true;

#ifdef ESP32
  auto onWifiEvent = [this](WiFiEvent_t event, WiFiEventInfo_t) {
    switch (event) {
    case ARDUINO_EVENT_WIFI_STA_START:
    case ARDUINO_EVENT_WIFI_AP_START:
      wifiDriverActive_.store(true, std::memory_order_release);
      applyWifiSleepPolicy();
      updateCoexPreference();
      if (radioChangeCb_ != nullptr) radioChangeCb_();
      break;
    case ARDUINO_EVENT_WIFI_STA_CONNECTED:
    case ARDUINO_EVENT_WIFI_STA_GOT_IP:
    case ARDUINO_EVENT_WIFI_AP_STOP:
      if (radioChangeCb_ != nullptr) radioChangeCb_();
      break;
    case ARDUINO_EVENT_WIFI_STA_DISCONNECTED:
      if (radioChangeCb_ != nullptr) radioChangeCb_();
      break;
    case ARDUINO_EVENT_WIFI_STA_STOP:
      if (WiFi.getMode() == WIFI_OFF) {
        wifiDriverActive_.store(false, std::memory_order_release);
        lastCoexPref_.store(-1, std::memory_order_release);
      }
      break;
    default:
      break;
    }
  };

  WiFi.onEvent(onWifiEvent, ARDUINO_EVENT_WIFI_STA_START);
  WiFi.onEvent(onWifiEvent, ARDUINO_EVENT_WIFI_AP_START);
  WiFi.onEvent(onWifiEvent, ARDUINO_EVENT_WIFI_STA_CONNECTED);
  WiFi.onEvent(onWifiEvent, ARDUINO_EVENT_WIFI_STA_GOT_IP);
  WiFi.onEvent(onWifiEvent, ARDUINO_EVENT_WIFI_AP_STOP);
  WiFi.onEvent(onWifiEvent, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFi.onEvent(onWifiEvent, ARDUINO_EVENT_WIFI_STA_STOP);

  if (WiFi.getMode() != WIFI_OFF) {
    wifiDriverActive_.store(true, std::memory_order_release);
    applyWifiSleepPolicy();
    updateCoexPreference();
  }
#endif
}

void RadioCoordinator::setEspNowHooks(ScanStateCallback scanCb, RadioChangeCallback radioChangeCb) {
  scanCb_ = scanCb;
  radioChangeCb_ = radioChangeCb;
}

bool RadioCoordinator::tryAcquireTls(TlsOwner owner) noexcept {
  if (owner == TlsOwner::None) return false;
  const uint8_t desired = static_cast<uint8_t>(owner);
  uint8_t expected = static_cast<uint8_t>(TlsOwner::None);
  if (tlsOwner_.compare_exchange_strong(expected, desired, std::memory_order_acq_rel, std::memory_order_acquire)) {
    return true;
  }
  return expected == desired;
}

void RadioCoordinator::releaseTls(TlsOwner owner) noexcept {
  if (owner == TlsOwner::None) return;
  uint8_t expected = static_cast<uint8_t>(owner);
  tlsOwner_.compare_exchange_strong(expected, static_cast<uint8_t>(TlsOwner::None), std::memory_order_acq_rel,
                                      std::memory_order_relaxed);
}

void RadioCoordinator::setBleTransferActive(bool active) {
  const bool prev = bleTransferActive_.exchange(active, std::memory_order_acq_rel);
  if (prev != active) {
    updateCoexPreference();
  }
}

void RadioCoordinator::setWifiScanning(bool scanning) {
  const bool prev = wifiScanning_.exchange(scanning, std::memory_order_acq_rel);
  if (prev != scanning && scanCb_ != nullptr) {
    scanCb_(scanning);
  }
}

void RadioCoordinator::applyWifiSleepPolicy() {
#ifdef ESP32
#if ACHAEMENID_ENABLE_BLE
  // ESP-IDF software coexistence requires modem sleep (WIFI_PS_MIN_MODEM) when BLE shares the 2.4 GHz radio.
  esp_wifi_set_ps(WIFI_PS_MIN_MODEM);
#else
  esp_wifi_set_ps(WIFI_PS_NONE);
#endif
#endif
}

void RadioCoordinator::updateCoexPreference() {
#ifdef ESP32
  if (!wifiDriverActive_.load(std::memory_order_acquire)) return;
  const esp_coex_prefer_t desired =
      bleTransferActive_.load(std::memory_order_acquire) ? ESP_COEX_PREFER_BALANCE : ESP_COEX_PREFER_WIFI;
  const int8_t desiredVal = static_cast<int8_t>(desired);
  if (lastCoexPref_.load(std::memory_order_relaxed) == desiredVal) return;

  const esp_err_t err = esp_coex_preference_set(desired);
  if (err == ESP_OK) {
    lastCoexPref_.store(desiredVal, std::memory_order_release);
    INFOF(FMT_COMPILE("[RadioCoex] Preference -> {}"), desired == ESP_COEX_PREFER_BALANCE ? "BALANCE" : "WIFI");
  }
#endif
}

} // namespace uniuno

