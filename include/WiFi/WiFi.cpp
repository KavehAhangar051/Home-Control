/*
 ESP8266WiFi.cpp - WiFi library for esp8266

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
}

#include "WiFiAsm.h"

// -----------------------------------------------------------------------------------------------------------------------
// ---------------------------------------------------------- Debug
// ------------------------------------------------------
// -----------------------------------------------------------------------------------------------------------------------

/**
 * Output WiFi settings to an object derived from Print interface (like Serial).
 * @param p Print interface
 */
void WiFiClass::printDiag(Print& p) {
  static constexpr const char* const kModes[] = {"NULL", "STA", "AP", "STA+AP", "NAN"};
  static constexpr size_t kModeCount = sizeof(kModes) / sizeof(kModes[0]);

  wifi_mode_t mode = WIFI_MODE_NULL;
  esp_wifi_get_mode(&mode);

  uint8_t primaryChan = 0;
  wifi_second_chan_t secondChan = WIFI_SECOND_CHAN_NONE;
  esp_wifi_get_channel(&primaryChan, &secondChan);

  const size_t modeIdx = static_cast<size_t>(mode);
  p.print("Mode: ");
  p.println((modeIdx < kModeCount) ? kModes[modeIdx] : "UNKNOWN");

  p.print("Channel: ");
  p.println(primaryChan);

  wifi_config_t conf;
  memset(&conf, 0, sizeof(wifi_config_t));
  esp_wifi_get_config((wifi_interface_t)WIFI_IF_STA, &conf);

  char ssidBuf[33];
  const size_t ssidLen = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(conf.sta.ssid), 32U);
  memcpy(ssidBuf, conf.sta.ssid, ssidLen);
  ssidBuf[ssidLen] = '\0';

  p.print("SSID (");
  p.print(ssidLen);
  p.print("): ");
  p.println(ssidBuf);

  char passBuf[65];
  const size_t passLen = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(conf.sta.password), 64U);
  memcpy(passBuf, conf.sta.password, passLen);
  passBuf[passLen] = '\0';

  p.print("Passphrase (");
  p.print(passLen);
  p.print("): ");
  p.println(passBuf);

  p.print("BSSID set: ");
  p.println(conf.sta.bssid_set);
}

void WiFiClass::enableProv(bool status) {
  prov_enable = status;
}

bool WiFiClass::isProvEnabled() {
  return prov_enable;
}

WiFiClass WiFi;

#endif /* SOC_WIFI_SUPPORTED */
