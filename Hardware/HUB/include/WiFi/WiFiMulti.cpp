/**
 *
 * @file WiFiMulti.cpp
 * @date 16.05.2015
 * @author Markus Sattler
 *
 * Copyright (c) 2015 Markus Sattler. All rights reserved.
 * This file is part of the esp8266 core for Arduino environment.
 *
 * This library is free software; you can redistribute it and/or
 * modify it under the terms of the GNU Lesser General Public
 * License as published by the Free Software Foundation; either
 * version 2.1 of the License, or (at your option) any later version.
 *
 * This library is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with this library; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin St, Fifth Floor, Boston, MA  02110-1301  USA
 *
 */

#include "WiFiMulti.h"
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED
#include "WiFiAsm.h"
#include <limits.h>
#include <string.h>
#include <esp_wifi.h>
#include <esp32-hal.h>

WiFiMulti::WiFiMulti() {
  ipv6_support = false;
}

void WiFiMulti::APlistClean(void) {
  APlist.clear();
}

WiFiMulti::~WiFiMulti() {
  APlistClean();
}

#if CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT
bool WiFiMulti::addAP(const char* ssid, const char* passphrase, const char* username, const char* identity) {
#else
bool WiFiMulti::addAP(const char* ssid, const char* passphrase) {
#endif /* CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT */
  const size_t ssidLen = wifi_asm::asm_strlen(ssid);
  if (UNLIKELY(ssidLen == 0U || ssidLen > 32U)) {
    log_e("[WIFI][APlistAdd] no ssid or ssid too long");
    return false;
  }

  const size_t passLen = passphrase ? wifi_asm::asm_strlen(passphrase) : 0U;
  if (UNLIKELY(passLen > 63U)) {
    log_e("[WIFI][APlistAdd] passphrase too long");
    return false;
  }

#if CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT
  const size_t userLen = username ? wifi_asm::asm_strlen(username) : 0U;
  const size_t idLen = identity ? wifi_asm::asm_strlen(identity) : 0U;
  if (UNLIKELY(userLen > 63U || idLen > 63U)) {
    log_e("[WIFI][APlistAdd] enterprise credential too long");
    return false;
  }
#endif /* CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT */

  WifiAPlist_t newAP{};
  memcpy(newAP.ssid, ssid, ssidLen);
  newAP.ssid[ssidLen] = '\0';
  newAP.ssidLen = static_cast<uint8_t>(ssidLen);

  if (passLen > 0U) {
    memcpy(newAP.passphrase, passphrase, passLen);
    newAP.passphrase[passLen] = '\0';
    newAP.hasPassphrase = true;
  }

#if CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT
  if (userLen > 0U) {
    memcpy(newAP.username, username, userLen);
    newAP.username[userLen] = '\0';
    newAP.hasUsername = true;
  }
  if (identity) {
    memcpy(newAP.identity, identity, idLen);
    newAP.identity[idLen] = '\0';
    newAP.hasIdentity = true;
  }
#endif /* CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT */

  newAP.hasFailed = false;

  // Deduplicate by SSID: update existing entry in-place rather than growing APlist with stale duplicates
  for (auto& existing : APlist) {
    if (existing.ssidLen == newAP.ssidLen && memcmp(existing.ssid, newAP.ssid, newAP.ssidLen) == 0) {
      existing = newAP;
      log_i("[WIFI][APlistAdd] update SSID: %s", existing.ssid);
      return true;
    }
  }

  APlist.push_back(newAP);
  log_i("[WIFI][APlistAdd] add SSID: %s", newAP.ssid);
  return true;
}

uint8_t WiFiMulti::run(uint32_t connectTimeout, bool scanHidden) {
  int16_t scanResult;
  uint32_t startTime;
  uint8_t status = WiFi.status();
  if (status == WL_CONNECTED) {
    if (!_bWFMInit && static_cast<bool>(_connectionTestCBFunc)) {
      if (_connectionTestCBFunc() == true) {
        _bWFMInit = true;
        return status;
      }
    } else {
      if (!_bStrict) {
        return status;
      } else {
        // Zero-heap connected SSID check directly against driver config
        wifi_config_t conf;
        if (esp_wifi_get_config(WIFI_IF_STA, &conf) == ESP_OK) {
          const size_t curLen = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(conf.sta.ssid), 32U);
          for (const auto& ap : APlist) {
            if (ap.ssidLen == curLen && memcmp(ap.ssid, conf.sta.ssid, curLen) == 0) {
              return status;
            }
          }
        }
      }
    }
    WiFi.disconnect(false, false);
    vTaskDelay(pdMS_TO_TICKS(10));
    status = WiFi.status();
  }

  scanResult = WiFi.scanNetworks(false, scanHidden);
  if (scanResult == WIFI_SCAN_RUNNING) {
    // scan is running
    return WL_NO_SSID_AVAIL;
  } else if (scanResult >= 0) {
    // scan done analyze
    int32_t bestIndex = -1;
    int bestNetworkDb = INT_MIN;
    int bestNetworkSec = WIFI_AUTH_MAX;
    uint8_t bestBSSID[6] = {0};
    int32_t bestChannel = 0;

    log_i("[WIFI] scan done");

    if (scanResult == 0) {
      log_e("[WIFI] no networks found");
    } else {
      log_i("[WIFI] %d networks found", scanResult);

      int16_t failCount = 0;
      int16_t foundCount = 0;
      for (int16_t i = 0; i < scanResult; ++i) {
        const wifi_ap_record_t* rec = reinterpret_cast<const wifi_ap_record_t*>(WiFi.getScanInfoByIndex(i));
        if (!rec) {
          continue;
        }

        const char* ssid_scan = reinterpret_cast<const char*>(rec->ssid);
        const size_t scanSsidLen = wifi_asm::boundedStrLen(ssid_scan, 32U);
        int32_t rssi_scan = rec->rssi;
        uint8_t sec_scan = rec->authmode;
        const uint8_t* BSSID_scan = rec->bssid;
        int32_t chan_scan = rec->primary;
        bool hidden_scan = (scanSsidLen == 0U) && scanHidden;

        // add any Open WiFi AP to the list, if allowed with setAllowOpenAP(true)
        if (_bAllowOpenAP && sec_scan == WIFI_AUTH_OPEN && scanSsidLen > 0U) {
          bool found = false;
          for (const auto& check : APlist) {
            if (check.ssidLen == scanSsidLen && memcmp(check.ssid, ssid_scan, scanSsidLen) == 0) {
              found = true;
              break;
            }
          }
          if (!found) {
            char openSsid[33];
            memcpy(openSsid, ssid_scan, scanSsidLen);
            openSsid[scanSsidLen] = '\0';
            log_i("[WIFI][APlistAdd] adding Open WiFi SSID: %s", openSsid);
            addAP(openSsid);
          }
        }

        if (hidden_scan) {
          log_v("hidden ssid on channel %" PRIi32 " found, trying to connect with known credentials...", chan_scan);
        }

        bool known = false;
        for (uint32_t x = 0; x < APlist.size(); x++) {
          const WifiAPlist_t& entry = APlist[x];

          if (hidden_scan ||
              (entry.ssidLen == scanSsidLen && memcmp(entry.ssid, ssid_scan, scanSsidLen) == 0)) {
            if (!hidden_scan) {
              log_v("known ssid: %s, has failed: %s", entry.ssid, entry.hasFailed ? "yes" : "no");
              foundCount++;
            }
            if (!entry.hasFailed) {
              if (hidden_scan) {
                WiFi.begin(entry.ssid, entry.hasPassphrase ? entry.passphrase : NULL, chan_scan, BSSID_scan);
                vTaskDelay(pdMS_TO_TICKS(100));

                status = WiFi.status();
                startTime = wifi_asm::fast_millis();

                while (status != WL_CONNECTED && status != WL_CONNECT_FAILED && status != WL_NO_SSID_AVAIL &&
                       (wifi_asm::fast_millis() - startTime) <= connectTimeout) {
                  vTaskDelay(pdMS_TO_TICKS(10));
                  status = WiFi.status();
                }

                WiFi.disconnect();
                vTaskDelay(pdMS_TO_TICKS(10));

                if (status == WL_CONNECTED) {
                  log_v("hidden ssid %s found", entry.ssid);
                  ssid_scan = entry.ssid;
                  foundCount++;
                } else {
                  continue;
                }
              }
              known = true;
              log_v("rssi_scan: %" PRIi32 ", bestNetworkDb: %d", rssi_scan, bestNetworkDb);
              if (rssi_scan > bestNetworkDb) { // best network
#if CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT
                if (sec_scan == WIFI_AUTH_OPEN || ((sec_scan != WIFI_AUTH_WPA2_ENTERPRISE) && entry.hasPassphrase) ||
                    ((sec_scan == WIFI_AUTH_WPA2_ENTERPRISE) && entry.hasPassphrase && entry.hasUsername &&
                     entry.hasIdentity)) {
#else
                if (sec_scan == WIFI_AUTH_OPEN || entry.hasPassphrase) { // check for passphrase if not open wlan
#endif
                  log_v("best network is now: %s", ssid_scan);
                  bestIndex = x;
                  bestNetworkSec = sec_scan;
                  bestNetworkDb = rssi_scan;
                  bestChannel = chan_scan;
                  memcpy(bestBSSID, BSSID_scan, sizeof(bestBSSID));
                } else {
                  log_v("insufficient credentials for %s", ssid_scan);
                }
              }
              break;
            } else {
              failCount++;
            }
          }
        }

        log_d("%s%d: [%" PRIi32 "][%02X:%02X:%02X:%02X:%02X:%02X] %s (%" PRIi32 ") (%c) (%s)",
              known ? " --->   " : "        ", i, chan_scan, BSSID_scan[0], BSSID_scan[1], BSSID_scan[2], BSSID_scan[3],
              BSSID_scan[4], BSSID_scan[5], ssid_scan, rssi_scan, (sec_scan == WIFI_AUTH_OPEN) ? ' ' : '*',
              (hidden_scan) ? "hidden" : "visible");
      }
      log_v("foundCount = %d, failCount = %d", foundCount, failCount);
      // if all known visible APs in the list have failed, reset the failure flags
      if (foundCount > 0 && foundCount == failCount) {
        resetFails(); // keeps trying the APs in the list
      }
    }
    // clean up ram
    WiFi.scanDelete();

    if (bestIndex >= 0) {
      const WifiAPlist_t& bestNetwork = APlist[bestIndex];
      log_i("[WIFI] Connecting BSSID: %02X:%02X:%02X:%02X:%02X:%02X SSID: %s Channel: %" PRIi32 " (%d)", bestBSSID[0],
            bestBSSID[1], bestBSSID[2], bestBSSID[3], bestBSSID[4], bestBSSID[5], bestNetwork.ssid, bestChannel,
            bestNetworkDb);

#if CONFIG_LWIP_IPV6
      if (ipv6_support == true) {
        WiFi.enableIPv6();
      }
#endif
      WiFi.disconnect();
      vTaskDelay(pdMS_TO_TICKS(10));
      const char* passArg =
          (bestNetworkSec == WIFI_AUTH_OPEN || !bestNetwork.hasPassphrase) ? NULL : bestNetwork.passphrase;
#if CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT
      if (bestNetworkSec != WIFI_AUTH_WPA2_ENTERPRISE) {
        WiFi.begin(bestNetwork.ssid, passArg, bestChannel, bestBSSID);
      } else {
        WiFi.begin(bestNetwork.ssid, WPA2_AUTH_PEAP, bestNetwork.identity, bestNetwork.username, bestNetwork.passphrase,
                   NULL, NULL, NULL, -1, bestChannel, bestBSSID);
      }
#else
      WiFi.begin(bestNetwork.ssid, passArg, bestChannel, bestBSSID);
#endif /* CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT */
      status = WiFi.status();
      _bWFMInit = true;

      startTime = wifi_asm::fast_millis();
      // wait for connection, explicit auth/SSID failure, or timeout
      while (status != WL_CONNECTED && status != WL_CONNECT_FAILED && status != WL_NO_SSID_AVAIL &&
             (wifi_asm::fast_millis() - startTime) <= connectTimeout) {
        vTaskDelay(pdMS_TO_TICKS(10));
        status = WiFi.status();
      }

      if (status == WL_CONNECTED) {
        log_i("[WIFI] Connecting done.");
        log_d("[WIFI] SSID: %s", WiFi.SSID().c_str());
        log_d("[WIFI] IP: %s", WiFi.localIP().toString().c_str());
        log_d("[WIFI] MAC: %s", WiFi.BSSIDstr().c_str());
        log_d("[WIFI] Channel: %" PRIi32, WiFi.channel());

        if (static_cast<bool>(_connectionTestCBFunc)) {
          // We connected to an AP but if it's a captive portal we're not going anywhere. Test it.
          if (_connectionTestCBFunc()) {
            resetFails();
          } else {
            markAsFailed(bestIndex);
            WiFi.disconnect();
            vTaskDelay(pdMS_TO_TICKS(10));
            status = WiFi.status();
          }
        } else {
          resetFails();
        }
      } else {
        log_e("[WIFI] Connecting Failed (%d).", status);
        markAsFailed(bestIndex);
      }
    } else {
      log_e("[WIFI] no matching wifi found!");
    }
  } else {
    // start scan
    log_d("[WIFI] delete old wifi config...");
    WiFi.disconnect();

    log_d("[WIFI] start scan");
    // scan wifi async mode
    WiFi.scanNetworks(true);
  }

  return status;
}

#if CONFIG_LWIP_IPV6
void WiFiMulti::enableIPv6(bool state) {
  ipv6_support = state;
}
#endif

void WiFiMulti::markAsFailed(int32_t i) {
  if (i >= 0 && static_cast<size_t>(i) < APlist.size()) {
    APlist[i].hasFailed = true;
    log_d("[WIFI] Marked SSID %s as failed", APlist[i].ssid);
  }
}

void WiFiMulti::resetFails() {
  for (uint32_t i = 0; i < APlist.size(); i++) {
    APlist[i].hasFailed = false;
  }
  log_d("[WIFI] Resetting failure flags");
}

void WiFiMulti::setStrictMode(bool bStrict) {
  _bStrict = bStrict;
}

void WiFiMulti::setAllowOpenAP(bool bAllowOpenAP) {
  _bAllowOpenAP = bAllowOpenAP;
}

void WiFiMulti::setConnectionTestCallbackFunc(ConnectionTestCB_t cbFunc) {
  _connectionTestCBFunc = std::move(cbFunc);
}

#endif /* SOC_WIFI_SUPPORTED */
