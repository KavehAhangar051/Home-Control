/*
 * SPDX-FileCopyrightText: 2023 Espressif Systems (Shanghai) CO LTD
 *
 * SPDX-License-Identifier: Apache-2.0
 */

#include "Arduino.h"
#include "NetworkManager.h"
#include "NetworkAsm.h"
#include "IPAddress.h"
#include "esp_netif.h"
#include "lwip/dns.h"
#include "esp_mac.h"
#include "netdb.h"
#include <cstdio>
#include <cstring>
#include <Utilities/modern_format.h>
#include <freertos/FreeRTOS.h>
#include <freertos/portmacro.h>

// Memory-for-Speed: Compact 4-slot IPv4 DNS cache (60s TTL) eliminates repeated
// blocking lwip_getaddrinfo() UDP lookups during WSS/MQTT/HTTP reconnect bursts.
static constexpr size_t kDnsCacheSlots = 4U;
static_assert((kDnsCacheSlots & (kDnsCacheSlots - 1U)) == 0U, "kDnsCacheSlots must be power of two");
static constexpr uint32_t kDnsCacheTtlMs = 60000UL;
struct DnsCacheEntry {
  char host[64];
  uint32_t ipv4;
  uint32_t timestampMs;
  uint8_t hostLen;
  bool valid;
};
static DnsCacheEntry s_dnsCache[kDnsCacheSlots] = {};
static uint8_t s_dnsCacheNext = 0U;
static uint8_t s_dnsGlobalIpState = 0U; // bit 0: hasGlobalV4, bit 1: hasGlobalV6
static portMUX_TYPE s_dnsCacheMux = portMUX_INITIALIZER_UNLOCKED;

NetworkManager::NetworkManager() {}

NetworkInterface* getNetifByID(Network_Interface_ID id);

bool NetworkManager::begin() {
  static bool initialized = false;
  if (!initialized) {
    initialized = true;
#if CONFIG_IDF_TARGET_ESP32
    uint8_t mac[8];
    if (esp_base_mac_addr_get(mac) != ESP_OK && esp_efuse_mac_get_default(mac) == ESP_OK) {
      esp_base_mac_addr_set(mac);
    }
#endif
    initialized = esp_netif_init() == ESP_OK;
    if (!initialized) {
      log_e("esp_netif_init failed!");
    }
  }
  if (initialized) {
    initNetworkEvents();
  }
  return initialized;
}

/**
 * Resolve the given hostname to an IP address.
 * @param aHostname     Name to be resolved
 * @param aResult       IPAddress structure to store the returned IP address
 * @return 1 if aIPAddrString was successfully converted to an IP address,
 *          else error code
 */
int NetworkManager::hostByName(const char* aHostname, IPAddress& aResult) {
  aResult = static_cast<uint32_t>(0);
  if (UNLIKELY(aHostname == nullptr || aHostname[0] == '\0')) {
    return 0;
  }

  // First check if the host parses as a literal address
  if (aResult.fromString(aHostname)) {
    return 1;
  }

  // Check if we have a global address assigned to one of the interfaces.
  bool hasGlobalV6Now = false;
  bool hasGlobalV4Now = false;
  for (int i = 0; i < ESP_NETIF_ID_MAX; ++i) {
    NetworkInterface* iface = getNetifByID(static_cast<Network_Interface_ID>(i));
    if (iface != nullptr) {
      if (iface->hasGlobalIPv6()) {
        hasGlobalV6Now = true;
      }
      if (iface->hasIP()) {
        hasGlobalV4Now = true;
      }
    }
    if (hasGlobalV6Now && hasGlobalV4Now) {
      break;
    }
  }

  // Synchronized global IP state transition check across cores
  const uint8_t newState =
      static_cast<uint8_t>((hasGlobalV4Now ? 1U : 0U) | (hasGlobalV6Now ? 2U : 0U));
  bool stateChanged = false;
  portENTER_CRITICAL(&s_dnsCacheMux);
  if (UNLIKELY(s_dnsGlobalIpState != newState)) {
    s_dnsGlobalIpState = newState;
    for (size_t i = 0U; i < kDnsCacheSlots; ++i) {
      s_dnsCache[i].valid = false;
    }
    stateChanged = true;
  }
  portEXIT_CRITICAL(&s_dnsCacheMux);

  if (UNLIKELY(stateChanged)) {
    dns_clear_cache();
    log_d("Clearing DNS cache");
  }

  const size_t hostLen = network_asm::asm_strlen(aHostname);
  const uint32_t nowMs = network_asm::fast_millis();
  if (LIKELY(!hasGlobalV6Now && hostLen > 0U && hostLen < sizeof(s_dnsCache[0].host))) {
    const uint8_t targetLen = static_cast<uint8_t>(hostLen);
    uint32_t cachedIpv4 = 0U;
    bool cacheHit = false;
    portENTER_CRITICAL(&s_dnsCacheMux);
    for (size_t i = 0U; i < kDnsCacheSlots; ++i) {
      if (s_dnsCache[i].valid && s_dnsCache[i].hostLen == targetLen &&
          static_cast<uint32_t>(nowMs - s_dnsCache[i].timestampMs) < kDnsCacheTtlMs &&
          memcmp(s_dnsCache[i].host, aHostname, targetLen) == 0) {
        cachedIpv4 = s_dnsCache[i].ipv4;
        cacheHit = true;
        break;
      }
    }
    portEXIT_CRITICAL(&s_dnsCacheMux);
    if (LIKELY(cacheHit)) {
      aResult = IPAddress(cachedIpv4);
      return 1;
    }
  }

  err_t err = ERR_OK;
  const char* servname = "0";
  struct addrinfo* res = nullptr;
  struct addrinfo hints = {};
  hints.ai_socktype = SOCK_STREAM;

#if CONFIG_LWIP_IPV6
  // Workaround: LWIP AF_UNSPEC always prefers IPv4; query IPv6 first when global IPv6 is active.
  if (hasGlobalV6Now) {
    hints.ai_family = AF_INET6;
    err = lwip_getaddrinfo(aHostname, servname, &hints, &res);

    if (err == ERR_OK) {
      const struct sockaddr_in6* ipv6 = reinterpret_cast<const struct sockaddr_in6*>(res->ai_addr);
      aResult = IPAddress(IPv6, ipv6->sin6_addr.s6_addr);
      log_d("DNS found IPv6 first %s", aResult.toString().c_str());
      lwip_freeaddrinfo(res);
      return 1;
    }
  }
#endif

  hints.ai_family = AF_UNSPEC;
  err = lwip_getaddrinfo(aHostname, servname, &hints, &res);

  if (err == ERR_OK) {
#if CONFIG_LWIP_IPV6
    if (res->ai_family == AF_INET6) {
      const struct sockaddr_in6* ipv6 = reinterpret_cast<const struct sockaddr_in6*>(res->ai_addr);
      aResult = IPAddress(IPv6, ipv6->sin6_addr.s6_addr);
      log_d("DNS found IPv6 %s", aResult.toString().c_str());
    } else {
#endif
      const struct sockaddr_in* ipv4 = reinterpret_cast<const struct sockaddr_in*>(res->ai_addr);
      const uint32_t resolvedAddr = ipv4->sin_addr.s_addr;
      aResult = IPAddress(resolvedAddr);
      if (hostLen > 0U && hostLen < sizeof(s_dnsCache[0].host) && resolvedAddr != 0U) {
        const uint8_t targetLen = static_cast<uint8_t>(hostLen);
        // Capture timestamp outside critical section
        const uint32_t resolvedMs = network_asm::fast_millis();
        portENTER_CRITICAL(&s_dnsCacheMux);
        size_t slot = s_dnsCacheNext;
        for (size_t i = 0U; i < kDnsCacheSlots; ++i) {
          if (!s_dnsCache[i].valid ||
              (s_dnsCache[i].hostLen == targetLen && memcmp(s_dnsCache[i].host, aHostname, targetLen) == 0)) {
            slot = i;
            break;
          }
        }
        memcpy(s_dnsCache[slot].host, aHostname, targetLen + 1U);
        s_dnsCache[slot].ipv4 = resolvedAddr;
        s_dnsCache[slot].timestampMs = resolvedMs;
        s_dnsCache[slot].hostLen = targetLen;
        s_dnsCache[slot].valid = true;
        if (slot == s_dnsCacheNext) {
          s_dnsCacheNext = static_cast<uint8_t>((s_dnsCacheNext + 1U) & (kDnsCacheSlots - 1U));
        }
        portEXIT_CRITICAL(&s_dnsCacheMux);
      }
      log_d("DNS found IPv4 %s", aResult.toString().c_str());
#if CONFIG_LWIP_IPV6
    }
#endif

    lwip_freeaddrinfo(res);
    return 1;
  }

  log_e("DNS Failed for '%s' with error '%d'", aHostname, err);
  return err;
}

uint8_t* NetworkManager::macAddress(uint8_t* mac) {
  if (UNLIKELY(!mac)) {
    return nullptr;
  }
  esp_base_mac_addr_get(mac);
  return mac;
}

String NetworkManager::macAddress(void) {
  uint8_t mac[6] = {0, 0, 0, 0, 0, 0};
  char macStr[18];
  macAddress(mac);
  network_asm::formatMacHex(mac, macStr);
  return String(macStr);
}

static char s_defaultHostname[32] = {
    0,
};

const char* NetworkManager::getHostname() {
  if (s_defaultHostname[0] == '\0') {
    uint8_t eth_mac[6] = {0, 0, 0, 0, 0, 0};
    esp_base_mac_addr_get(eth_mac);
    uniuno::fmt_util::format_bounded(s_defaultHostname, sizeof(s_defaultHostname), FMT_COMPILE("{}{:02X}{:02X}{:02X}"),
                                     CONFIG_IDF_TARGET "-", eth_mac[3], eth_mac[4], eth_mac[5]);
  }
  return static_cast<const char*>(s_defaultHostname);
}

bool NetworkManager::setHostname(const char* name) {
  if (name) {
    uniuno::fmt_util::format_bounded(s_defaultHostname, sizeof(s_defaultHostname), FMT_COMPILE("{}"), name);
  }
  return true;
}

bool NetworkManager::setDefaultInterface(NetworkInterface& ifc) {
  return ifc.setDefault();
}

NetworkInterface* NetworkManager::getDefaultInterface() {
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  esp_netif_t* netif = esp_netif_get_default_netif();
#else
  esp_netif_t* netif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
#endif
  for (int i = 0; i < ESP_NETIF_ID_MAX; ++i) {
    NetworkInterface* iface = getNetifByID(static_cast<Network_Interface_ID>(i));
    if (iface != nullptr && iface->netif() == netif) {
      return iface;
    }
  }
  return nullptr;
}

bool NetworkManager::isOnline() {
  for (int i = 0; i < ESP_NETIF_ID_MAX; ++i) {
    if (i != ESP_NETIF_ID_AP) {
      NetworkInterface* iface = getNetifByID(static_cast<Network_Interface_ID>(i));
      if (iface != nullptr && iface->connected() && (iface->hasIP() || iface->hasGlobalIPv6())) {
        return true;
      }
    }
  }
  return false;
}

size_t NetworkManager::printTo(Print& out) const {
  size_t bytes = 0U;

  for (int i = 0; i < ESP_NETIF_ID_MAX; ++i) {
    NetworkInterface* iface = getNetifByID(static_cast<Network_Interface_ID>(i));
    if (iface != nullptr && iface->netif() != nullptr) {
      bytes += out.println(*iface);
    }
  }
  return bytes;
}

NetworkManager Network;
