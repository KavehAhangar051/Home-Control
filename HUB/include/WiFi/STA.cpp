/*
 * SPDX-FileCopyrightText: 2023 Espressif Systems (Shanghai) CO LTD
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#include "WiFi.h"
#include "WiFiGeneric.h"
#include "WiFiSTA.h"
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED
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
#include "lwip/dns.h"
#include <esp_smartconfig.h>
#include <esp_netif.h>
#include "esp_mac.h"

#if __has_include("esp_eap_client.h")
#include "esp_eap_client.h"
#else
#include "esp_wpa2.h"
#endif

#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)
#define esp_interface_t wifi_interface_t
#define ESP_IF_WIFI_STA WIFI_IF_STA
#define WIFI_REASON_ASSOC_EXPIRE WIFI_REASON_DISASSOC_DUE_TO_INACTIVITY
#define WIFI_REASON_NOT_AUTHED WIFI_REASON_CLASS2_FRAME_FROM_NONAUTH_STA
#define WIFI_REASON_NOT_ASSOCED WIFI_REASON_CLASS3_FRAME_FROM_NONASSOC_STA
#endif

#include "WiFiAsm.h"

esp_netif_t* get_esp_interface_netif(esp_interface_t interface);

static STAClass* _sta_network_if = NULL;
static bool s_staFirstConnect = true;
static bool s_retryWithoutPmf = false;
static uint32_t s_lastAutoReconnectMs = 0;

static esp_event_handler_instance_t _sta_ev_instance = NULL;
static void _sta_event_cb(void* arg, esp_event_base_t event_base, int32_t event_id, void* event_data) {
  if (event_base == WIFI_EVENT) {
    ((STAClass*)arg)->_onStaEvent(event_id, event_data);
  }
}

static inline bool _is_staReconnectableReason(uint8_t reason) {
  return wifi_asm::isReconnectableReason(reason);
}

#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
static const char* auth_mode_str(int authmode) {
  switch (authmode) {
  case WIFI_AUTH_OPEN:
    return ("OPEN");
    break;
  case WIFI_AUTH_WEP:
    return ("WEP");
    break;
  case WIFI_AUTH_WPA_PSK:
    return ("WPA_PSK");
    break;
  case WIFI_AUTH_WPA2_PSK:
    return ("WPA2_PSK");
    break;
  case WIFI_AUTH_WPA_WPA2_PSK:
    return ("WPA_WPA2_PSK");
    break;
  case WIFI_AUTH_WPA2_ENTERPRISE:
    return ("WPA2_ENTERPRISE");
    break;
  case WIFI_AUTH_WPA3_PSK:
    return ("WPA3_PSK");
    break;
  case WIFI_AUTH_WPA2_WPA3_PSK:
    return ("WPA2_WPA3_PSK");
    break;
  case WIFI_AUTH_WAPI_PSK:
    return ("WPAPI_PSK");
    break;
  default:
    break;
  }
  return ("UNKNOWN");
}
#endif

static void _onStaArduinoEvent(arduino_event_t* ev) {
  if (_sta_network_if == NULL || ev->event_id < ARDUINO_EVENT_WIFI_STA_START ||
      ev->event_id > ARDUINO_EVENT_WIFI_STA_LOST_IP) {
    return;
  }
  log_v("Arduino STA Event: %d - %s", ev->event_id, Network.eventName(ev->event_id));

  if (ev->event_id == ARDUINO_EVENT_WIFI_STA_START) {
    s_staFirstConnect = true;
    _sta_network_if->_setStatus(WL_DISCONNECTED);
    if (esp_wifi_set_ps(WiFi.getSleep()) != ESP_OK) {
      log_e("esp_wifi_set_ps failed");
    }
  } else if (ev->event_id == ARDUINO_EVENT_WIFI_STA_STOP) {
    s_staFirstConnect = true;
    s_retryWithoutPmf = false;
    s_lastAutoReconnectMs = 0;
    _sta_network_if->_setStatus(WL_STOPPED);
  } else if (ev->event_id == ARDUINO_EVENT_WIFI_STA_CONNECTED) {
    s_retryWithoutPmf = false;
    _sta_network_if->_setStatus(WL_IDLE_STATUS);
#if CONFIG_LWIP_IPV6
    if (_sta_network_if->getStatusBits() & ESP_NETIF_WANT_IP6_BIT) {
      esp_err_t err = esp_netif_create_ip6_linklocal(_sta_network_if->netif());
      if (err != ESP_OK) {
        log_e("Failed to enable IPv6 Link Local on STA:  0x%x: %s", err, esp_err_to_name(err));
      } else {
        log_v("Enabled IPv6 Link Local on %s", _sta_network_if->desc());
      }
    }
#endif
  } else if (ev->event_id == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
    uint8_t reason = ev->event_info.wifi_sta_disconnected.reason;
    // Reason 0 causes crash, use reason 1 (UNSPECIFIED) instead
    if (UNLIKELY(!reason)) {
      reason = WIFI_REASON_UNSPECIFIED;
    }
    log_w("Reason: %u - %s", reason, WiFi.STA.disconnectReasonName((wifi_err_reason_t)reason));
    if (reason == WIFI_REASON_NO_AP_FOUND) {
      _sta_network_if->_setStatus(WL_NO_SSID_AVAIL);
    } else if ((reason == WIFI_REASON_AUTH_FAIL) && !s_staFirstConnect) {
      _sta_network_if->_setStatus(WL_CONNECT_FAILED);
    } else if (reason == WIFI_REASON_BEACON_TIMEOUT || reason == WIFI_REASON_HANDSHAKE_TIMEOUT) {
      _sta_network_if->_setStatus(WL_CONNECTION_LOST);
    } else if (reason == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT) {
      // Some WPA2 APs/hotspots time out 4-way handshake when PMF-capable is advertised; toggle on retry.
      s_retryWithoutPmf = !s_retryWithoutPmf;
      _sta_network_if->_setStatus(WL_DISCONNECTED);
    } else if (reason == WIFI_REASON_AUTH_EXPIRE) {

    } else {
      _sta_network_if->_setStatus(WL_DISCONNECTED);
    }

    bool DoReconnect = false;
    if (reason == WIFI_REASON_ASSOC_LEAVE) { // Voluntarily disconnected. Don't reconnect!
    } else if ((WiFiGenericClass::getStatusBits() & WIFI_SCANNING_BIT) != 0) {
      // Do not collide with an active Wi-Fi scan (prevents ESP_ERR_WIFI_STATE scan abort)
      log_d("WiFi AutoReconnect deferred: scan in progress");
    } else if (s_staFirstConnect) { // Retry once for all failure reasons
      s_staFirstConnect = false;
      DoReconnect = true;
      log_d("WiFi Reconnect Running");
    } else if (_sta_network_if->getAutoReconnect() && _is_staReconnectableReason(reason)) {
      DoReconnect = true;
      log_d("WiFi AutoReconnect Running");
    } else if (reason == WIFI_REASON_ASSOC_FAIL) {
      _sta_network_if->_setStatus(WL_CONNECT_FAILED);
    }
    if (DoReconnect) {
      // Lightweight reconnect-storm guard: prevents 0ms radio spin from starving SoftAP/event loop
      const uint32_t nowMs = wifi_asm::fast_millis();
      if (s_lastAutoReconnectMs != 0U && (nowMs - s_lastAutoReconnectMs) < 150U) {
        vTaskDelay(pdMS_TO_TICKS(50));
      }
      s_lastAutoReconnectMs = wifi_asm::fast_millis();
      if (_sta_network_if->connected()) {
        _sta_network_if->disconnect();
      }
      _sta_network_if->connect();
    }
  } else if (ev->event_id == ARDUINO_EVENT_WIFI_STA_GOT_IP) {
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    uint8_t* ip = (uint8_t*)&(ev->event_info.got_ip.ip_info.ip.addr);
    uint8_t* mask = (uint8_t*)&(ev->event_info.got_ip.ip_info.netmask.addr);
    uint8_t* gw = (uint8_t*)&(ev->event_info.got_ip.ip_info.gw.addr);
    log_v("STA IP: %u.%u.%u.%u, MASK: %u.%u.%u.%u, GW: %u.%u.%u.%u", ip[0], ip[1], ip[2], ip[3], mask[0], mask[1],
          mask[2], mask[3], gw[0], gw[1], gw[2], gw[3]);
#endif
    s_staFirstConnect = true;
    _sta_network_if->_setStatus(WL_CONNECTED);
  } else if (ev->event_id == ARDUINO_EVENT_WIFI_STA_LOST_IP) {
    _sta_network_if->_setStatus(WL_IDLE_STATUS);
  }
}

void STAClass::_onStaEvent(int32_t event_id, void* event_data) {
  arduino_event_t arduino_event;
  arduino_event.event_id = ARDUINO_EVENT_MAX;

  if (event_id == WIFI_EVENT_STA_START) {
    log_v("STA Started");
    arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_START;
    setStatusBits(ESP_NETIF_STARTED_BIT);
  } else if (event_id == WIFI_EVENT_STA_STOP) {
    log_v("STA Stopped");
    arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_STOP;
    clearStatusBits(ESP_NETIF_STARTED_BIT | ESP_NETIF_CONNECTED_BIT | ESP_NETIF_HAS_IP_BIT |
                    ESP_NETIF_HAS_LOCAL_IP6_BIT | ESP_NETIF_HAS_GLOBAL_IP6_BIT | ESP_NETIF_HAS_STATIC_IP_BIT);
  } else if (event_id == WIFI_EVENT_STA_AUTHMODE_CHANGE) {
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    wifi_event_sta_authmode_change_t* event = (wifi_event_sta_authmode_change_t*)event_data;
    log_v("STA Auth Mode Changed: From: %s, To: %s", auth_mode_str(event->old_mode), auth_mode_str(event->new_mode));
#endif
    arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_AUTHMODE_CHANGE;
    memcpy(&arduino_event.event_info.wifi_sta_authmode_change, event_data, sizeof(wifi_event_sta_authmode_change_t));
  } else if (event_id == WIFI_EVENT_STA_CONNECTED) {
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    wifi_event_sta_connected_t* event = (wifi_event_sta_connected_t*)event_data;
    log_v("STA Connected: SSID: %s, BSSID: " MACSTR ", Channel: %u, Auth: %s", event->ssid, MAC2STR(event->bssid),
          event->channel, auth_mode_str(event->authmode));
#endif
    arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_CONNECTED;
    memcpy(&arduino_event.event_info.wifi_sta_connected, event_data, sizeof(wifi_event_sta_connected_t));
    setStatusBits(ESP_NETIF_CONNECTED_BIT);
  } else if (event_id == WIFI_EVENT_STA_DISCONNECTED) {
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    wifi_event_sta_disconnected_t* event = (wifi_event_sta_disconnected_t*)event_data;
    log_v("STA Disconnected: SSID: %s, BSSID: " MACSTR ", Reason: %u", event->ssid, MAC2STR(event->bssid),
          event->reason);
#endif
    arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_DISCONNECTED;
    memcpy(&arduino_event.event_info.wifi_sta_disconnected, event_data, sizeof(wifi_event_sta_disconnected_t));
    clearStatusBits(ESP_NETIF_CONNECTED_BIT | ESP_NETIF_HAS_IP_BIT | ESP_NETIF_HAS_LOCAL_IP6_BIT |
                    ESP_NETIF_HAS_GLOBAL_IP6_BIT);
  } else {
    return;
  }

  if (arduino_event.event_id < ARDUINO_EVENT_MAX) {
    Network.postEvent(&arduino_event);
  }
}

STAClass::STAClass()
    : _minSecurity(WIFI_AUTH_WPA2_PSK), _scanMethod(WIFI_FAST_SCAN), _sortMethod(WIFI_CONNECT_AP_BY_SIGNAL),
      _autoReconnect(true), _status(WL_STOPPED), _wifi_sta_event_handle(0) {
  _sta_network_if = this;
}

STAClass::~STAClass() {
  // Calling end() here causes a lot of WiFi code to be linked to the final executable by just including "WiFi.h"
  // If globals are disabled, then the user should call WiFi.STA.end() before destroying the WiFi object
  // end();
  _sta_network_if = NULL;
}

// STAClass::status() is FORCE_INLINE in WiFiSTA.h

WIFI_S3_IRAM void STAClass::_setStatus(wl_status_t status) {
  _status.store(status, std::memory_order_release);
}

/**
 * Sets the working bandwidth of the STA mode
 * @param m wifi_bandwidth_t
 */
bool STAClass::bandwidth(wifi_bandwidth_t bandwidth) {
  if (!begin()) {
    return false;
  }

  esp_err_t err;
  err = esp_wifi_set_bandwidth(WIFI_IF_STA, bandwidth);
  if (err) {
    log_e("Could not set STA bandwidth! 0x%x: %s", err, esp_err_to_name(err));
    return false;
  }

  return true;
}

bool STAClass::onEnable() {
  if (_sta_ev_instance == NULL &&
      esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID, &_sta_event_cb, this, &_sta_ev_instance)) {
    log_e("event_handler_instance_register for WIFI_EVENT Failed!");
    return false;
  }
  if (_esp_netif == NULL) {
    _esp_netif = get_esp_interface_netif(ESP_IF_WIFI_STA);
    if (_esp_netif == NULL) {
      log_e("STA was enabled, but netif is NULL???");
      return false;
    }
    /* attach to receive events */
    _wifi_sta_event_handle = Network.onSysEvent(_onStaArduinoEvent);
    initNetif(ESP_NETIF_ID_STA);
  }
  return true;
}

bool STAClass::onDisable() {
  Network.removeEvent(_wifi_sta_event_handle);
  _wifi_sta_event_handle = 0;
  s_staFirstConnect = true;
  s_retryWithoutPmf = false;
  s_lastAutoReconnectMs = 0;
  // we just set _esp_netif to NULL here, so destroyNetif() does not try to destroy it.
  // That would be done by WiFi.enableSTA(false) if AP is not enabled, or when it gets disabled
  _esp_netif = NULL;
  destroyNetif();
  if (_sta_ev_instance != NULL) {
    esp_event_handler_instance_unregister(WIFI_EVENT, ESP_EVENT_ANY_ID, _sta_ev_instance);
    _sta_ev_instance = NULL;
  }
  return true;
}

bool STAClass::begin(bool tryConnect) {
  if (!WiFi.enableSTA(true)) {
    log_e("STA enable failed!");
    return false;
  }
  if (!waitStatusBits(ESP_NETIF_STARTED_BIT, 1000)) {
    log_e("Failed to start STA!");
    return false;
  }
  if (tryConnect) {
    return connect();
  }
  return true;
}

bool STAClass::end() {
  if (!WiFi.enableSTA(false)) {
    log_e("STA disable failed!");
    return false;
  }
  return true;
}

bool STAClass::connect() {
  if (_esp_netif == NULL) {
    log_e("STA not started! You must call begin() first.");
    return false;
  }

  if (connected()) {
    log_w("STA already connected.");
    return true;
  }

  wifi_config_t current_conf;
  if (esp_wifi_get_config(WIFI_IF_STA, &current_conf) != ESP_OK) {
    log_e("STA config failed");
    return false;
  }
  // Only write STA config when PMF capability actually changed (avoids NVS flash wear & cache stalls)
  const bool desiredPmf = !s_retryWithoutPmf;
  if (current_conf.sta.pmf_cfg.capable != desiredPmf) {
    current_conf.sta.pmf_cfg.capable = desiredPmf;
    if (esp_wifi_set_config(WIFI_IF_STA, &current_conf) != ESP_OK) {
      log_e("STA config failed");
      return false;
    }
  }

  if ((getStatusBits() & ESP_NETIF_HAS_STATIC_IP_BIT) == 0) {
    esp_netif_dhcp_status_t dhcpStatus = ESP_NETIF_DHCP_INIT;
    if (esp_netif_dhcpc_get_status(_esp_netif, &dhcpStatus) != ESP_OK || dhcpStatus != ESP_NETIF_DHCP_STARTED) {
      if (!config()) {
        log_e("STA failed to configure dynamic IP!");
        return false;
      }
    }
  }

  esp_err_t err = esp_wifi_connect();
  if (err) {
    log_e("STA connect failed! 0x%x: %s", err, esp_err_to_name(err));
    return false;
  }
  return true;
}

/**
 * Start Wifi connection
 * if passphrase is set the most secure supported mode will be automatically selected
 * @param ssid const char*          Pointer to the SSID string.
 * @param passphrase const char *   Optional. Passphrase. Valid characters in a passphrase must be between ASCII 32-126
 * (decimal).
 * @param bssid uint8_t[6]          Optional. BSSID / MAC of AP
 * @param channel                   Optional. Channel of AP
 * @param tryConnect                Optional. call connect
 * @return
 */
bool STAClass::connect(const char* ssid, const char* passphrase, int32_t channel, const uint8_t* bssid,
                       bool tryConnect) {
  if (_esp_netif == NULL) {
    log_e("STA not started! You must call begin() first.");
    return false;
  }

  if (connected()) {
    log_w("STA currently connected. Disconnecting...");
    if (!disconnect(true, 1000)) {
      return false;
    }
  }

  const size_t ssidLen = wifi_asm::asm_strlen(ssid);
  if (UNLIKELY(ssidLen == 0U || ssidLen > 32U)) {
    log_e("SSID too long or missing!");
    return false;
  }

  const size_t passLen = passphrase ? wifi_asm::asm_strlen(passphrase) : 0U;
  if (UNLIKELY(passLen > 64U)) {
    log_e("passphrase too long!");
    return false;
  }

  // Fresh connection attempt resets first-retry & PMF fallback state
  s_staFirstConnect = true;
  s_retryWithoutPmf = false;
  s_lastAutoReconnectMs = 0;

  wifi_config_t conf;
  memset(&conf, 0, sizeof(wifi_config_t));
  conf.sta.channel = channel;
  conf.sta.scan_method = _scanMethod;
  conf.sta.sort_method = _sortMethod;
  conf.sta.threshold.rssi = -127;
  conf.sta.pmf_cfg.capable = true;
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(4, 4, 0)
  conf.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;
#endif
  wifi_asm::copyWifiField(reinterpret_cast<char*>(conf.sta.ssid), ssid, 32U);
  if (passLen > 0U) {
    conf.sta.threshold.authmode = _minSecurity;
    wifi_asm::copyWifiField(reinterpret_cast<char*>(conf.sta.password), passphrase, 64U);
  }
  if (bssid != NULL) {
    conf.sta.bssid_set = 1;
    memcpy(conf.sta.bssid, bssid, 6);
  }

  esp_err_t err = esp_wifi_set_config(WIFI_IF_STA, &conf);
  if (err != ESP_OK) {
    log_e("STA clear config failed! 0x%x: %s", err, esp_err_to_name(err));
    return false;
  }

  if ((getStatusBits() & ESP_NETIF_HAS_STATIC_IP_BIT) == 0) {
    esp_netif_dhcp_status_t dhcpStatus = ESP_NETIF_DHCP_INIT;
    if (esp_netif_dhcpc_get_status(_esp_netif, &dhcpStatus) != ESP_OK || dhcpStatus != ESP_NETIF_DHCP_STARTED) {
      if (!config()) {
        log_e("STA failed to configure dynamic IP!");
        return false;
      }
    }
  }

  if (tryConnect) {
    err = esp_wifi_connect();
    if (err) {
      log_e("STA connect failed! 0x%x: %s", err, esp_err_to_name(err));
      return false;
    }
  }
  return true;
}

#if CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT
/**
 * Start Wifi connection with a WPA2 Enterprise AP
 * if passphrase is set the most secure supported mode will be automatically selected
 * @param ssid const char*          Pointer to the SSID string.
 * @param method wpa2_method_t      The authentication method of WPA2 (WPA2_AUTH_TLS, WPA2_AUTH_PEAP, WPA2_AUTH_TTLS)
 * @param wpa2_identity  const char*          Pointer to the entity
 * @param wpa2_username  const char*          Pointer to the username
 * @param password const char *     Pointer to the password.
 * @param ca_pem const char*        Pointer to a string with the contents of a  .pem  file with CA cert
 * @param client_crt const char*        Pointer to a string with the contents of a .crt file with client cert
 * @param client_key const char*        Pointer to a string with the contents of a .key file with client key
 * @param bssid uint8_t[6]          Optional. BSSID / MAC of AP
 * @param channel                   Optional. Channel of AP
 * @param tryConnect                Optional. call connect
 * @return
 */
bool STAClass::connect(const char* wpa2_ssid, wpa2_auth_method_t method, const char* wpa2_identity,
                       const char* wpa2_username, const char* wpa2_password, const char* ca_pem, const char* client_crt,
                       const char* client_key, int ttls_phase2_type, int32_t channel, const uint8_t* bssid,
                       bool tryConnect) {
  if (_esp_netif == NULL) {
    log_e("STA not started! You must call begin() first.");
    return false;
  }

  if (connected()) {
    log_w("STA currently connected. Disconnecting...");
    if (!disconnect(true, 1000)) {
      return false;
    }
  }

  const size_t ssidLen = wifi_asm::asm_strlen(wpa2_ssid);
  if (UNLIKELY(ssidLen == 0U || ssidLen > 32U)) {
    log_e("SSID too long or missing!");
    return false;
  }

  const size_t idLen = wpa2_identity ? wifi_asm::asm_strlen(wpa2_identity) : 0U;
  if (UNLIKELY(idLen > 64U)) {
    log_e("identity too long!");
    return false;
  }

  const size_t userLen = wpa2_username ? wifi_asm::asm_strlen(wpa2_username) : 0U;
  if (UNLIKELY(userLen > 64U)) {
    log_e("username too long!");
    return false;
  }

  const size_t passLen = wpa2_password ? wifi_asm::asm_strlen(wpa2_password) : 0U;
  if (UNLIKELY(passLen > 64U)) {
    log_e("password too long!");
    return false;
  }

  if (ttls_phase2_type >= 0) {
#if __has_include("esp_eap_client.h")
    esp_eap_client_set_ttls_phase2_method((esp_eap_ttls_phase2_types)ttls_phase2_type);
#else
    esp_wifi_sta_wpa2_ent_set_ttls_phase2_method((esp_eap_ttls_phase2_types)ttls_phase2_type);
#endif
  }

  if (ca_pem) {
    const size_t caLen = wifi_asm::asm_strlen(ca_pem);
#if __has_include("esp_eap_client.h")
    esp_eap_client_set_ca_cert((uint8_t*)ca_pem, caLen);
#else
    esp_wifi_sta_wpa2_ent_set_ca_cert((uint8_t*)ca_pem, caLen);
#endif
  }

  if (client_crt) {
    const size_t crtLen = wifi_asm::asm_strlen(client_crt);
    const size_t keyLen = client_key ? wifi_asm::asm_strlen(client_key) : 0U;
#if __has_include("esp_eap_client.h")
    esp_eap_client_set_certificate_and_key((uint8_t*)client_crt, crtLen, (uint8_t*)client_key, keyLen, NULL, 0);
#else
    esp_wifi_sta_wpa2_ent_set_cert_key((uint8_t*)client_crt, crtLen, (uint8_t*)client_key, keyLen, NULL, 0);
#endif
  }

  if (wpa2_identity) {
#if __has_include("esp_eap_client.h")
    esp_eap_client_set_identity((uint8_t*)wpa2_identity, idLen);
#else
    esp_wifi_sta_wpa2_ent_set_identity((uint8_t*)wpa2_identity, idLen);
#endif
  }
  if (method == WPA2_AUTH_PEAP || method == WPA2_AUTH_TTLS) {
    if (wpa2_username) {
#if __has_include("esp_eap_client.h")
      esp_eap_client_set_username((uint8_t*)wpa2_username, userLen);
#else
      esp_wifi_sta_wpa2_ent_set_username((uint8_t*)wpa2_username, userLen);
#endif
    }
    if (wpa2_password) {
#if __has_include("esp_eap_client.h")
      esp_eap_client_set_password((uint8_t*)wpa2_password, passLen);
#else
      esp_wifi_sta_wpa2_ent_set_password((uint8_t*)wpa2_password, passLen);
#endif
    }
  }
#if __has_include("esp_eap_client.h")
  esp_wifi_sta_enterprise_enable(); // set config settings to enable function
#else
  esp_wifi_sta_wpa2_ent_enable(); // set config settings to enable function
#endif

  return connect(wpa2_ssid, NULL, channel, bssid, tryConnect); // connect to wifi
}
#endif /* CONFIG_ESP_WIFI_ENTERPRISE_SUPPORT */

bool STAClass::disconnect(bool eraseap, unsigned long timeout) {
  esp_err_t err = esp_wifi_disconnect();
  if (err != ESP_OK) {
    log_e("STA disconnect failed! 0x%x: %s", err, esp_err_to_name(err));
    return false;
  }

  if (timeout) {
    const uint32_t start = wifi_asm::fast_millis();
    while (connected() && ((wifi_asm::fast_millis() - start) < timeout)) {
      vTaskDelay(pdMS_TO_TICKS(5));
    }
    if (connected()) {
      return false;
    }
  }

  if (eraseap) {
    if (!started()) {
      log_e("STA not started! You must call begin first.");
      return false;
    }
    wifi_config_t conf;
    memset(&conf, 0, sizeof(wifi_config_t));
    err = esp_wifi_set_config(WIFI_IF_STA, &conf);
    if (err != ESP_OK) {
      log_e("STA clear config failed! 0x%x: %s", err, esp_err_to_name(err));
      return false;
    }
  }

  return true;
}

bool STAClass::reconnect() {
  if (connected()) {
    if (esp_wifi_disconnect() != ESP_OK) {
      return false;
    }
  }
  return esp_wifi_connect() == ESP_OK;
}

bool STAClass::erase() {
  if (!started()) {
    log_e("STA not started! You must call begin first.");
    return false;
  }
  return esp_wifi_restore() == ESP_OK;
}

uint8_t STAClass::waitForConnectResult(unsigned long timeoutLength) {
  // 1 and 3 have STA enabled
  if ((WiFiGenericClass::getMode() & WIFI_MODE_STA) == 0) {
    return WL_DISCONNECTED;
  }
  const uint32_t start = wifi_asm::fast_millis();
  for (;;) {
    const wl_status_t st = status();
    if (st != WL_IDLE_STATUS && st < WL_DISCONNECTED) {
      return static_cast<uint8_t>(st);
    }
    const uint32_t elapsed = wifi_asm::fast_millis() - start;
    if (elapsed >= timeoutLength) {
      return static_cast<uint8_t>(st);
    }
    const uint32_t remaining = static_cast<uint32_t>(timeoutLength) - elapsed;
    const uint32_t slice = wifi_asm::asm_min_u32(remaining, 25U);
    if (waitStatusBits(ESP_NETIF_HAS_IP_BIT, slice) != 0) {
      const wl_status_t after = status();
      if (after == WL_CONNECTED) {
        return static_cast<uint8_t>(after);
      }
      // Allow arduino_events task to finalize WL_CONNECTED status store
      vTaskDelay(1);
    }
  }
}

bool STAClass::setAutoReconnect(bool autoReconnect) {
  _autoReconnect = autoReconnect;
  return true;
}

bool STAClass::getAutoReconnect() {
  return _autoReconnect;
}

/**
 * Set STA inactive (beacon timeout) time.
 * If the station does not receive a beacon from the connected AP within this time,
 * it disconnects. Default is 6 seconds; minimum is 3 seconds.
 * Must be called after STA has been started (e.g. after WiFi.begin()).
 * @param seconds inactive time in seconds (>= 3)
 * @return true on success
 */
bool STAClass::setInactiveTime(uint16_t seconds) {
  static constexpr uint16_t kMinInactiveTimeSec = 3;
  if (seconds < kMinInactiveTimeSec) {
    log_e("Inactive time must be at least %u seconds", kMinInactiveTimeSec);
    return false;
  }
  if (!started()) {
    log_w("STA has not been started");
    return false;
  }
  esp_err_t err = esp_wifi_set_inactive_time(WIFI_IF_STA, seconds);
  if (err != ESP_OK) {
    log_e("esp_wifi_set_inactive_time failed!: 0x%x: %s", err, esp_err_to_name(err));
  }
  return err == ESP_OK;
}

/**
 * Get STA inactive (beacon timeout) time in seconds.
 * Must be called after STA has been started.
 * @return inactive time in seconds, or 0 on failure
 */
uint16_t STAClass::getInactiveTime() {
  if (!started()) {
    log_w("STA has not been started");
    return 0;
  }
  uint16_t seconds = 0;
  esp_err_t err = esp_wifi_get_inactive_time(WIFI_IF_STA, &seconds);
  if (err != ESP_OK) {
    log_e("esp_wifi_get_inactive_time failed!: 0x%x: %s", err, esp_err_to_name(err));
    return 0;
  }
  return seconds;
}

void STAClass::setMinSecurity(wifi_auth_mode_t minSecurity) {
  _minSecurity = minSecurity;
}

void STAClass::setScanMethod(wifi_scan_method_t scanMethod) {
  _scanMethod = scanMethod;
}

void STAClass::setSortMethod(wifi_sort_method_t sortMethod) {
  _sortMethod = sortMethod;
}

String STAClass::SSID() const {
  if (!started()) {
    return String();
  }
  wifi_config_t conf;
  if (esp_wifi_get_config(WIFI_IF_STA, &conf) == ESP_OK) {
    char ssidBuf[33];
    const size_t len = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(conf.sta.ssid), 32U);
    memcpy(ssidBuf, conf.sta.ssid, len);
    ssidBuf[len] = '\0';
    return String(ssidBuf);
  }
  return String();
}

String STAClass::psk() const {
  if (!started()) {
    return String();
  }
  wifi_config_t conf;
  if (esp_wifi_get_config((wifi_interface_t)ESP_IF_WIFI_STA, &conf) == ESP_OK) {
    char passBuf[65];
    const size_t len = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(conf.sta.password), 64U);
    memcpy(passBuf, conf.sta.password, len);
    passBuf[len] = '\0';
    return String(passBuf);
  }
  return String();
}

uint8_t* STAClass::BSSID(uint8_t* buff) {
  static uint8_t bssid[6];
  wifi_ap_record_t info;
  if (!started()) {
    return NULL;
  }
  esp_err_t err = esp_wifi_sta_get_ap_info(&info);
  if (buff != NULL) {
    if (err) {
      memset(buff, 0, 6);
    } else {
      memcpy(buff, info.bssid, 6);
    }
    return buff;
  }
  if (!err) {
    memcpy(bssid, info.bssid, 6);
    return reinterpret_cast<uint8_t*>(bssid);
  }
  return NULL;
}

String STAClass::BSSIDstr() {
  if (!started()) {
    return String();
  }
  wifi_ap_record_t info;
  if (esp_wifi_sta_get_ap_info(&info) != ESP_OK) {
    return String();
  }
  char mac[18];
  wifi_asm::formatMacStr(info.bssid, mac);
  return String(mac);
}

int8_t STAClass::RSSI() {
  if (!started()) {
    return 0;
  }
  wifi_ap_record_t info;
  if (!esp_wifi_sta_get_ap_info(&info)) {
    return info.rssi;
  }
  return 0;
}

size_t STAClass::printDriverInfo(Print& out) const {
  size_t bytes = 0;
  wifi_ap_record_t info;
  if (!started()) {
    return bytes;
  }
  if (esp_wifi_sta_get_ap_info(&info) != ESP_OK) {
    return bytes;
  }
  char ssidBuf[33];
  const size_t ssidLen = wifi_asm::boundedStrLen(reinterpret_cast<const char*>(info.ssid), 32U);
  memcpy(ssidBuf, info.ssid, ssidLen);
  ssidBuf[ssidLen] = '\0';
  bytes += out.print(",");
  bytes += out.print(ssidBuf);
  bytes += out.print(",CH:");
  bytes += out.print(info.primary);
  bytes += out.print(",RSSI:");
  bytes += out.print(info.rssi);
  bytes += out.print(",");
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  if (info.phy_11ax) {
    bytes += out.print("AX");
  } else
#endif
      if (info.phy_11n) {
    bytes += out.print("N");
  } else if (info.phy_11g) {
    bytes += out.print("G");
  } else if (info.phy_11b) {
    bytes += out.print("B");
  }
  if (info.phy_lr) {
    bytes += out.print(",");
    bytes += out.print("LR");
  }

  if (info.authmode == WIFI_AUTH_OPEN) {
    bytes += out.print(",OPEN");
  } else if (info.authmode == WIFI_AUTH_WEP) {
    bytes += out.print(",WEP");
  } else if (info.authmode == WIFI_AUTH_WPA_PSK) {
    bytes += out.print(",WPA_PSK");
  } else if (info.authmode == WIFI_AUTH_WPA2_PSK) {
    bytes += out.print(",WPA2_PSK");
  } else if (info.authmode == WIFI_AUTH_WPA_WPA2_PSK) {
    bytes += out.print(",WPA_WPA2_PSK");
  } else if (info.authmode == WIFI_AUTH_ENTERPRISE) {
    bytes += out.print(",EAP");
  } else if (info.authmode == WIFI_AUTH_WPA3_PSK) {
    bytes += out.print(",WPA3_PSK");
  } else if (info.authmode == WIFI_AUTH_WPA2_WPA3_PSK) {
    bytes += out.print(",WPA2_WPA3_PSK");
  } else if (info.authmode == WIFI_AUTH_WAPI_PSK) {
    bytes += out.print(",WAPI_PSK");
  } else if (info.authmode == WIFI_AUTH_OWE) {
    bytes += out.print(",OWE");
  } else if (info.authmode == WIFI_AUTH_WPA3_ENT_192) {
    bytes += out.print(",WPA3_ENT_SUITE_B_192_BIT");
  }

  return bytes;
}

/**
 * @brief Convert wifi_err_reason_t to a string.
 * @param [in] reason The reason to be converted.
 * @return A string representation of the error code.
 * @note: wifi_err_reason_t values as of Mar 2023 (arduino-esp32 r2.0.7) are: (1-39, 46-51, 67-68, 200-208) and are
 * defined in /tools/sdk/esp32/include/esp_wifi/include/esp_wifi_types.h.
 */
const char* STAClass::disconnectReasonName(wifi_err_reason_t reason) {
  static constexpr const char* const kLowReasons[] = {
      "UNSPECIFIED",                  // 1
      "AUTH_EXPIRE",                  // 2
      "AUTH_LEAVE",                   // 3
      "ASSOC_EXPIRE",                 // 4
      "ASSOC_TOOMANY",                // 5
      "NOT_AUTHED",                   // 6
      "NOT_ASSOCED",                  // 7
      "ASSOC_LEAVE",                  // 8
      "ASSOC_NOT_AUTHED",             // 9
      "DISASSOC_PWRCAP_BAD",          // 10
      "DISASSOC_SUPCHAN_BAD",         // 11
      "BSS_TRANSITION_DISASSOC",      // 12
      "IE_INVALID",                   // 13
      "MIC_FAILURE",                  // 14
      "4WAY_HANDSHAKE_TIMEOUT",       // 15
      "GROUP_KEY_UPDATE_TIMEOUT",     // 16
      "IE_IN_4WAY_DIFFERS",           // 17
      "GROUP_CIPHER_INVALID",         // 18
      "PAIRWISE_CIPHER_INVALID",      // 19
      "AKMP_INVALID",                 // 20
      "UNSUPP_RSN_IE_VERSION",        // 21
      "INVALID_RSN_IE_CAP",           // 22
      "802_1X_AUTH_FAILED",           // 23
      "CIPHER_SUITE_REJECTED",        // 24
      "TDLS_PEER_UNREACHABLE",        // 25
      "TDLS_UNSPECIFIED",             // 26
      "SSP_REQUESTED_DISASSOC",       // 27
      "NO_SSP_ROAMING_AGREEMENT",     // 28
      "BAD_CIPHER_OR_AKM",            // 29
      "NOT_AUTHORIZED_THIS_LOCATION", // 30
      "SERVICE_CHANGE_PERCLUDES_TS",  // 31
      "UNSPECIFIED_QOS",              // 32
      "NOT_ENOUGH_BANDWIDTH",         // 33
      "MISSING_ACKS",                 // 34
      "EXCEEDED_TXOP",                // 35
      "STA_LEAVING",                  // 36
      "END_BA",                       // 37
      "UNKNOWN_BA",                   // 38
      "TIMEOUT"                       // 39
  };

  struct SparseReason {
    uint8_t code;
    const char* name;
  };
  static constexpr SparseReason kHighReasons[] = {
      {WIFI_REASON_PEER_INITIATED, "PEER_INITIATED"},
      {WIFI_REASON_AP_INITIATED, "AP_INITIATED"},
      {WIFI_REASON_INVALID_FT_ACTION_FRAME_COUNT, "INVALID_FT_ACTION_FRAME_COUNT"},
      {WIFI_REASON_INVALID_PMKID, "INVALID_PMKID"},
      {WIFI_REASON_INVALID_MDE, "INVALID_MDE"},
      {WIFI_REASON_INVALID_FTE, "INVALID_FTE"},
      {WIFI_REASON_TRANSMISSION_LINK_ESTABLISH_FAILED, "TRANSMISSION_LINK_ESTABLISH_FAILED"},
      {WIFI_REASON_ALTERATIVE_CHANNEL_OCCUPIED, "ALTERATIVE_CHANNEL_OCCUPIED"},
      {WIFI_REASON_BEACON_TIMEOUT, "BEACON_TIMEOUT"},
      {WIFI_REASON_NO_AP_FOUND, "NO_AP_FOUND"},
      {WIFI_REASON_AUTH_FAIL, "AUTH_FAIL"},
      {WIFI_REASON_ASSOC_FAIL, "ASSOC_FAIL"},
      {WIFI_REASON_HANDSHAKE_TIMEOUT, "HANDSHAKE_TIMEOUT"},
      {WIFI_REASON_CONNECTION_FAIL, "CONNECTION_FAIL"},
      {WIFI_REASON_AP_TSF_RESET, "AP_TSF_RESET"},
      {WIFI_REASON_ROAMING, "ROAMING"},
      {WIFI_REASON_ASSOC_COMEBACK_TIME_TOO_LONG, "ASSOC_COMEBACK_TIME_TOO_LONG"}};

  const uint32_t r = static_cast<uint32_t>(reason);
  if (r >= 1 && r <= 39) {
    return kLowReasons[r - 1];
  }
  for (size_t i = 0; i < sizeof(kHighReasons) / sizeof(kHighReasons[0]); ++i) {
    if (kHighReasons[i].code == r) {
      return kHighReasons[i].name;
    }
  }
  return "";
}

#endif /* SOC_WIFI_SUPPORTED */
