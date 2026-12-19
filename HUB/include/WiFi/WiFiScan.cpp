/*
 ESP8266WiFiScan.cpp - WiFi library for esp8266

 Copyright (c) 2014 Ivan Grokhotkov. All rights reserved.
 This file is part of the esp8266 core for Arduino environment.

 This library is free software; you can redistribute it and/or
 modify it under the terms of the GNU Lesser General Public
 License as published by the Free Software Foundation; either
 version 2.1 of the License, or (at your option) any later version.

 This library is distributed in the hope that it will be useful,
 but WITHOUT ANY WARRANTY; without even the implied warranty of
 MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 Lesser General Public License for more details.

 You should have received a copy of the GNU Lesser General Public
 License along with this library; if not, write to the Free Software
 Foundation, Inc., 51 Franklin St, Fifth Floor, Boston, MA  02110-1301  USA

 Reworked on 28 Dec 2015 by Markus Sattler

 */

#include "WiFi.h"
#include "WiFiGeneric.h"
#include "WiFiScan.h"
#include "WiFiAsm.h"
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED

extern "C" {
#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <inttypes.h>
#include <string.h>
#include <esp_err.h>
#include <esp_wifi.h>
#include <esp_event.h>
#include <esp32-hal.h>
#include <lwip/ip_addr.h>
#include "lwip/err.h"
}

bool WiFiScanClass::_scanAsync = false;
uint32_t WiFiScanClass::_scanStarted = 0;
uint32_t WiFiScanClass::_scanTimeout = 60000;
uint16_t WiFiScanClass::_scanCount = 0;
uint32_t WiFiScanClass::_scanActiveMinTime = 100;

void* WiFiScanClass::_scanResult = nullptr;

// Zero-heap SRAM scan pool for up to 16 discovered APs (~1.4 KB), avoiding calloc/free churn
static constexpr uint16_t kStaticScanPoolCap = 16;
static wifi_ap_record_t s_staticScanPool[kStaticScanPoolCap];
static portMUX_TYPE s_scanMux = portMUX_INITIALIZER_UNLOCKED;

static void freeScanBuffer(void* ptr) {
  if (ptr && ptr != s_staticScanPool) {
    free(ptr);
  }
}

void WiFiScanClass::setScanTimeout(uint32_t ms) {
  WiFiScanClass::_scanTimeout = ms;
}

void WiFiScanClass::setScanActiveMinTime(uint32_t ms) {
  WiFiScanClass::_scanActiveMinTime = ms;
}

/**
 * Start scan WiFi networks available
 * @param async         run in async mode
 * @param show_hidden   show hidden networks
 * @return Number of discovered networks
 */
int16_t WiFiScanClass::scanNetworks(bool async, bool show_hidden, bool passive, uint32_t max_ms_per_chan,
                                    uint8_t channel, const char* ssid, const uint8_t* bssid) {
  if (WiFiGenericClass::getStatusBits() & WIFI_SCANNING_BIT) {
    return WIFI_SCAN_RUNNING;
  }

  WiFiScanClass::_scanAsync = async;

  if (!WiFi.STA.begin()) {
    return WIFI_SCAN_FAILED;
  }

  scanDelete();

  wifi_scan_config_t config;
  memset(&config, 0, sizeof(wifi_scan_config_t));
  config.ssid = (uint8_t*)ssid;
  config.bssid = (uint8_t*)bssid;
  config.channel = channel;
  config.show_hidden = show_hidden;
  if (passive) {
    config.scan_type = WIFI_SCAN_TYPE_PASSIVE;
    config.scan_time.passive = max_ms_per_chan;
  } else {
    config.scan_type = WIFI_SCAN_TYPE_ACTIVE;
    config.scan_time.active.min = _scanActiveMinTime;
    config.scan_time.active.max = max_ms_per_chan;
  }

  // Publish scanning state BEFORE starting radio scan so a fast single-channel _scanDone() can never race ahead.
  _scanStarted = wifi_asm::fast_millis();
  WiFiGenericClass::clearStatusBits(WIFI_SCAN_DONE_BIT);
  WiFiGenericClass::setStatusBits(WIFI_SCANNING_BIT);

  if (esp_wifi_scan_start(&config, false) == ESP_OK) {
    if (WiFiScanClass::_scanAsync) {
      return WIFI_SCAN_RUNNING;
    }
    if (WiFiGenericClass::waitStatusBits(WIFI_SCAN_DONE_BIT, _scanTimeout)) {
      return static_cast<int16_t>(WiFiScanClass::_scanCount);
    }
    // Synchronous scan timed out: explicitly stop hardware scan so radio is not left in scanning state
    esp_wifi_scan_stop();
  }
  WiFiGenericClass::clearStatusBits(WIFI_SCANNING_BIT);
  return WIFI_SCAN_FAILED;
}

/**
 * private
 * scan callback
 * @param result  void *arg
 * @param status STATUS
 */
void WiFiScanClass::_scanDone() {
  if (!(WiFiGenericClass::getStatusBits() & WIFI_SCANNING_BIT)) {
    return; // Ignore if not scanning, scan was started by other
  }

  // Detach any previous scan buffer before touching s_staticScanPool or heap (free strictly outside critical section)
  void* oldBuf = nullptr;
  portENTER_CRITICAL(&s_scanMux);
  oldBuf = WiFiScanClass::_scanResult;
  WiFiScanClass::_scanResult = nullptr;
  WiFiScanClass::_scanCount = 0;
  portEXIT_CRITICAL(&s_scanMux);
  freeScanBuffer(oldBuf);

  uint16_t apCount = 0;
  void* newBuf = nullptr;
  if (esp_wifi_scan_get_ap_num(&apCount) == ESP_OK && apCount > 0U) {
    if (apCount <= kStaticScanPoolCap) {
      newBuf = s_staticScanPool;
    } else {
      newBuf = calloc(apCount, sizeof(wifi_ap_record_t));
    }

    if (!newBuf) {
      apCount = 0;
    } else if (esp_wifi_scan_get_ap_records(&apCount, static_cast<wifi_ap_record_t*>(newBuf)) != ESP_OK) {
      freeScanBuffer(newBuf);
      newBuf = nullptr;
      apCount = 0;
    }
  } else {
    apCount = 0;
  }

  portENTER_CRITICAL(&s_scanMux);
  WiFiScanClass::_scanResult = newBuf;
  WiFiScanClass::_scanCount = apCount;
  portEXIT_CRITICAL(&s_scanMux);

  WiFiGenericClass::setStatusBits(WIFI_SCAN_DONE_BIT);
  WiFiGenericClass::clearStatusBits(WIFI_SCANNING_BIT);
}

/**
 *
 * @param i specify from which network item want to get the information
 * @return bss_info *
 */
void* WiFiScanClass::_getScanInfoByIndex(int i) {
  if (UNLIKELY(i < 0)) {
    return nullptr;
  }
  void* buf = nullptr;
  uint16_t count = 0;
  portENTER_CRITICAL(&s_scanMux);
  buf = WiFiScanClass::_scanResult;
  count = WiFiScanClass::_scanCount;
  portEXIT_CRITICAL(&s_scanMux);
  if (!buf || static_cast<uint32_t>(i) >= static_cast<uint32_t>(count)) {
    return nullptr;
  }
  return reinterpret_cast<wifi_ap_record_t*>(buf) + i;
}

/**
 * called to get the scan state in Async mode
 * @return scan result or status
 *          -1 if scan not fin
 *          -2 if scan not triggered
 */
int16_t WiFiScanClass::scanComplete() {
  const int bits = WiFiGenericClass::getStatusBits();
  if (bits & WIFI_SCAN_DONE_BIT) {
    return static_cast<int16_t>(WiFiScanClass::_scanCount);
  }

  if (bits & WIFI_SCANNING_BIT) {
    // Check if the delay expired, stop hardware scan and return WIFI_SCAN_FAILED in this case
    if ((wifi_asm::fast_millis() - WiFiScanClass::_scanStarted) > WiFiScanClass::_scanTimeout) {
      esp_wifi_scan_stop();
      WiFiGenericClass::clearStatusBits(WIFI_SCANNING_BIT);
      return WIFI_SCAN_FAILED;
    }
    return WIFI_SCAN_RUNNING;
  }

  return WIFI_SCAN_FAILED;
}

/**
 * delete last scan result from RAM
 */
void WiFiScanClass::scanDelete() {
  if ((WiFiGenericClass::getStatusBits() & WIFI_SCANNING_BIT) != 0) {
    esp_wifi_scan_stop();
  }
  WiFiGenericClass::clearStatusBits(WIFI_SCAN_DONE_BIT | WIFI_SCANNING_BIT);

  void* oldBuf = nullptr;
  portENTER_CRITICAL(&s_scanMux);
  oldBuf = WiFiScanClass::_scanResult;
  WiFiScanClass::_scanResult = nullptr;
  WiFiScanClass::_scanCount = 0;
  portEXIT_CRITICAL(&s_scanMux);
  freeScanBuffer(oldBuf);
}

/**
 * loads all infos from a scanned wifi in to the ptr parameters
 * @param networkItem uint8_t
 * @param ssid  const char**
 * @param encryptionType uint8_t *
 * @param RSSI int32_t *
 * @param BSSID uint8_t **
 * @param channel int32_t *
 * @return (true if ok)
 */
bool WiFiScanClass::getNetworkInfo(uint8_t i, String& ssid, uint8_t& encType, int32_t& rssi, uint8_t*& bssid,
                                   int32_t& channel) {
  wifi_ap_record_t* it = reinterpret_cast<wifi_ap_record_t*>(_getScanInfoByIndex(i));
  if (!it) {
    return false;
  }
  char ssidBuf[33];
  const size_t len = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(it->ssid), 32U);
  memcpy(ssidBuf, it->ssid, len);
  ssidBuf[len] = '\0';
  ssid = ssidBuf;
  encType = it->authmode;
  rssi = it->rssi;
  bssid = it->bssid;
  channel = it->primary;
  return true;
}

/**
 * Return the SSID discovered during the network scan.
 * @param i     specify from which network item want to get the information
 * @return       ssid string of the specified item on the networks scanned list
 */
String WiFiScanClass::SSID(uint8_t i) {
  wifi_ap_record_t* it = reinterpret_cast<wifi_ap_record_t*>(_getScanInfoByIndex(i));
  if (!it) {
    return String();
  }
  char ssidBuf[33];
  const size_t len = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(it->ssid), 32U);
  memcpy(ssidBuf, it->ssid, len);
  ssidBuf[len] = '\0';
  return String(ssidBuf);
}

/**
 * Return the encryption type of the networks discovered during the scanNetworks
 * @param i specify from which network item want to get the information
 * @return  encryption type (enum wl_enc_type) of the specified item on the networks scanned list
 */
wifi_auth_mode_t WiFiScanClass::encryptionType(uint8_t i) {
  wifi_ap_record_t* it = reinterpret_cast<wifi_ap_record_t*>(_getScanInfoByIndex(i));
  if (!it) {
    return WIFI_AUTH_OPEN;
  }
  return it->authmode;
}

/**
 * Return the RSSI of the networks discovered during the scanNetworks
 * @param i specify from which network item want to get the information
 * @return  signed value of RSSI of the specified item on the networks scanned list
 */
int32_t WiFiScanClass::RSSI(uint8_t i) {
  wifi_ap_record_t* it = reinterpret_cast<wifi_ap_record_t*>(_getScanInfoByIndex(i));
  if (!it) {
    return 0;
  }
  return it->rssi;
}

/**
 * return MAC / BSSID of scanned wifi
 * @param i specify from which network item want to get the information
 * @param buff optional buffer for the result uint8_t array with length 6
 * @return uint8_t * MAC / BSSID of scanned wifi
 */
uint8_t* WiFiScanClass::BSSID(uint8_t i, uint8_t* buff) {
  wifi_ap_record_t* it = reinterpret_cast<wifi_ap_record_t*>(_getScanInfoByIndex(i));
  if (buff != NULL) {
    if (!it) {
      memset(buff, 0, 6);
    } else {
      memcpy(buff, it->bssid, 6);
    }
    return buff;
  }
  if (!it) {
    return 0;
  }
  return it->bssid;
}

/**
 * return MAC / BSSID of scanned wifi
 * @param i specify from which network item want to get the information
 * @return String MAC / BSSID of scanned wifi
 */
String WiFiScanClass::BSSIDstr(uint8_t i) {
  wifi_ap_record_t* it = reinterpret_cast<wifi_ap_record_t*>(_getScanInfoByIndex(i));
  if (!it) {
    return String();
  }
  char mac[18];
  wifi_asm::formatMacStr(it->bssid, mac);
  return String(mac);
}

int32_t WiFiScanClass::channel(uint8_t i) {
  wifi_ap_record_t* it = reinterpret_cast<wifi_ap_record_t*>(_getScanInfoByIndex(i));
  if (!it) {
    return 0;
  }
  return it->primary;
}

#endif /* SOC_WIFI_SUPPORTED */
