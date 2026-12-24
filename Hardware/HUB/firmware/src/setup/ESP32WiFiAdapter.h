#pragma once

#ifdef ESP32

#include <WiFi.h>
#include <WiFiAdapter.h>
#include <NetworkConfigHelper.h>
#include <Optimization/SmallVector.h>
#include <Optimization/CompilerTraits.h>
#include <RadioCoordinator.h>
#include <Utilities/logging.h>
#include <cstdint>
#include <cstring>

namespace uniuno {

struct WiFiCredential {
  char ssid[33]{};
  char pass[64]{};
};

/**
 * @brief 100% non-blocking ESP32 Wi-Fi adapter using a 3-stage async state machine
 *        (Idle -> Scanning -> Connecting). Eliminates blocking WiFiMulti::run()
 *        and delay() loops on Core 1.
 */
class ESP32WiFiAdapter : public WiFiAdapter {
public:
  ESP32WiFiAdapter() {
    static bool eventHooked = false;
    if (!eventHooked) {
      eventHooked = true;
      WiFi.onEvent(
          [](WiFiEvent_t, WiFiEventInfo_t info) {
            WARNINGF(FMT_COMPILE("[WiFi] STA disconnected (reason={:d})"),
                     static_cast<unsigned int>(info.wifi_sta_disconnected.reason));
          },
          ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
      WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t) { INFO("[WiFi] STA associated; waiting for DHCP IP..."); },
                   ARDUINO_EVENT_WIFI_STA_CONNECTED);
    }
  }

  FORCE_INLINE bool mode(WiFiMode_t m) override {
    WiFi.persistent(false);
    const bool result = WiFi.mode(m);
    RadioCoordinator::instance().applyWifiSleepPolicy();
    return result;
  }

  FORCE_INLINE WiFiMode_t get_mode() override { return WiFi.getMode(); }

  bool add_access_point(const char* ssid, const char* passphrase) override {
    if (!net_config::isValidWifiCredential(ssid, passphrase)) {
      return false;
    }
    if (credentials_.full()) {
      return false;
    }

    WiFiCredential cred;
    net_config::copySafeString(cred.ssid, sizeof(cred.ssid), ssid);
    net_config::copySafeString(cred.pass, sizeof(cred.pass), passphrase);
    credentials_.push_back(cred);
    return true;
  }

  FORCE_INLINE wl_status_t status() override { return WiFi.status(); }

  wl_status_t run(unsigned int connectTimeoutMs = 5000) override {
    if (WiFi.status() == WL_CONNECTED) {
      failedMask_ = 0U;
      state_ = ConnectState::Idle;
      activeCredIndex_ = -1;
      return WL_CONNECTED;
    }

    if (credentials_.empty()) {
      return WL_CONNECT_FAILED;
    }

    const uint32_t now = millis();

    switch (state_) {
    case ConnectState::Idle: {
      const int16_t scanRes = WiFi.scanNetworks(true, false);
      if (scanRes == WIFI_SCAN_RUNNING) {
        RadioCoordinator::instance().setWifiScanning(true);
        state_ = ConnectState::Scanning;
        stateStartMs_ = now;
      } else if (scanRes >= 0) {
        RadioCoordinator::instance().setWifiScanning(false);
        state_ = ConnectState::Scanning;
        stateStartMs_ = now;
      } else {
        RadioCoordinator::instance().setWifiScanning(false);
        beginNextDirectCredential(now);
      }
      return WL_DISCONNECTED;
    }

    case ConnectState::Scanning: {
      const int16_t scanResult = WiFi.scanComplete();
      if (scanResult == WIFI_SCAN_RUNNING) {
        if ((now - stateStartMs_) >= kScanTimeoutMs) {
          WARNING("[WiFi] Async scan timed out; falling back to direct credential connect.");
          WiFi.scanDelete();
          RadioCoordinator::instance().setWifiScanning(false);
          state_ = ConnectState::Idle;
          beginNextDirectCredential(now);
        }
        return WL_DISCONNECTED;
      }

      RadioCoordinator::instance().setWifiScanning(false);
      if (scanResult == WIFI_SCAN_FAILED) {
        WiFi.scanDelete();
        state_ = ConnectState::Idle;
        beginNextDirectCredential(now);
        return WL_DISCONNECTED;
      }

      selectAndBeginBestFromScan(scanResult, now);
      return WL_DISCONNECTED;
    }

    case ConnectState::Connecting: {
      const wl_status_t st = WiFi.status();
      if (st == WL_CONNECTED) {
        failedMask_ = 0U;
        state_ = ConnectState::Idle;
        activeCredIndex_ = -1;
        return WL_CONNECTED;
      }

      if (st == WL_CONNECT_FAILED || st == WL_NO_SSID_AVAIL || (now - stateStartMs_) >= connectTimeoutMs) {
        if (activeCredIndex_ >= 0 && activeCredIndex_ < 8) {
          failedMask_ |= static_cast<uint8_t>(1U << activeCredIndex_);
        }
        WiFi.disconnect(false);
        activeCredIndex_ = -1;
        state_ = ConnectState::Idle;
      }
      return WL_DISCONNECTED;
    }
    }

    return WL_DISCONNECTED;
  }

  FORCE_INLINE bool disconnect(bool wifioff = false) override {
    state_ = ConnectState::Idle;
    activeCredIndex_ = -1;
    failedMask_ = 0U;
    WiFi.scanDelete();
    RadioCoordinator::instance().setWifiScanning(false);
    return WiFi.disconnect(wifioff);
  }

private:
  enum class ConnectState : uint8_t { Idle = 0, Scanning = 1, Connecting = 2 };

  static constexpr uint32_t kScanTimeoutMs = 8000U;

  void beginNextDirectCredential(uint32_t now) {
    if (credentials_.empty()) {
      state_ = ConnectState::Idle;
      return;
    }

    const size_t count = credentials_.size();
    const uint8_t allMask = static_cast<uint8_t>((1U << count) - 1U);
    if ((failedMask_ & allMask) == allMask) {
      failedMask_ = 0U;
    }

    int chosenIdx = -1;
    for (size_t offset = 0; offset < count; ++offset) {
      const size_t idx = (directCursor_ + offset) % count;
      if ((failedMask_ & static_cast<uint8_t>(1U << idx)) == 0U) {
        chosenIdx = static_cast<int>(idx);
        directCursor_ = static_cast<uint8_t>((idx + 1U) % count);
        break;
      }
    }

    if (chosenIdx < 0) {
      state_ = ConnectState::Idle;
      return;
    }

    const WiFiCredential& cred = credentials_[static_cast<size_t>(chosenIdx)];
    const char* passArg = (cred.pass[0] != '\0') ? cred.pass : nullptr;
    INFOF(FMT_COMPILE("[WiFi] Direct async connect to '{}'..."), cred.ssid);
    WiFi.begin(cred.ssid, passArg);
    activeCredIndex_ = static_cast<int8_t>(chosenIdx);
    state_ = ConnectState::Connecting;
    stateStartMs_ = now;
  }

  void selectAndBeginBestFromScan(int16_t scanCount, uint32_t now) {
    int bestScanIdx = -1;
    int bestCredIdx = -1;
    int32_t bestRssi = -1000;
    bool foundAnyKnown = false;

    for (int i = 0; i < scanCount; ++i) {
      const String scannedSsid = WiFi.SSID(static_cast<uint8_t>(i));
      const int32_t rssi = WiFi.RSSI(static_cast<uint8_t>(i));

      for (size_t c = 0; c < credentials_.size(); ++c) {
        if (std::strcmp(scannedSsid.c_str(), credentials_[c].ssid) == 0) {
          foundAnyKnown = true;
          if ((failedMask_ & static_cast<uint8_t>(1U << c)) != 0U) {
            continue;
          }
          if (bestCredIdx < 0 || rssi > bestRssi) {
            bestRssi = rssi;
            bestScanIdx = i;
            bestCredIdx = static_cast<int>(c);
          }
          break;
        }
      }
    }

    if (bestCredIdx >= 0 && bestScanIdx >= 0) {
      const WiFiCredential& cred = credentials_[static_cast<size_t>(bestCredIdx)];
      const char* passArg = (cred.pass[0] != '\0') ? cred.pass : nullptr;
      const int32_t channel = WiFi.channel(static_cast<uint8_t>(bestScanIdx));
      uint8_t bssidCopy[6]{};
      const uint8_t* rawBssid = WiFi.BSSID(static_cast<uint8_t>(bestScanIdx));
      bool hasBssid = false;
      if (rawBssid != nullptr) {
        std::memcpy(bssidCopy, rawBssid, sizeof(bssidCopy));
        hasBssid = true;
      }

      INFOF(FMT_COMPILE("[WiFi] Async connecting to '{}' (RSSI {:d} dBm, ch {:d})..."), cred.ssid,
            static_cast<long>(bestRssi), static_cast<long>(channel));
      WiFi.begin(cred.ssid, passArg, channel, hasBssid ? bssidCopy : nullptr);
      WiFi.scanDelete();

      activeCredIndex_ = static_cast<int8_t>(bestCredIdx);
      state_ = ConnectState::Connecting;
      stateStartMs_ = now;
      return;
    }

    WiFi.scanDelete();
    if (foundAnyKnown && failedMask_ != 0U) {
      failedMask_ = 0U;
    }
    state_ = ConnectState::Idle;
  }

  SmallVector<WiFiCredential, 5> credentials_;
  ConnectState state_ = ConnectState::Idle;
  uint32_t stateStartMs_ = 0U;
  uint8_t failedMask_ = 0U;
  uint8_t directCursor_ = 0U;
  int8_t activeCredIndex_ = -1;
};

} // namespace uniuno

#endif
