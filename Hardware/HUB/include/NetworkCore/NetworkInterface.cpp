/*
 * SPDX-FileCopyrightText: 2023 Espressif Systems (Shanghai) CO LTD
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#include "NetworkInterface.h"
#include "NetworkManager.h"
#include "NetworkAsm.h"
#include "esp_netif.h"
#include "esp_netif_defaults.h"
#include "esp_system.h"
#include "lwip/ip_addr.h"
#include "lwip/err.h"
#include "lwip/netif.h"
#include "dhcpserver/dhcpserver.h"
#include "dhcpserver/dhcpserver_options.h"
#include "esp32-hal-log.h"

static NetworkInterface* _interfaces[ESP_NETIF_ID_MAX] = {nullptr, nullptr, nullptr, nullptr, nullptr, nullptr};
static esp_event_handler_instance_t _ip_ev_instance = nullptr;

static NetworkInterface* getNetifByEspNetif(esp_netif_t* esp_netif) {
  for (int i = 0; i < ESP_NETIF_ID_MAX; ++i) {
    if (_interfaces[i] != nullptr && _interfaces[i]->netif() == esp_netif) {
      return _interfaces[i];
    }
  }
  return nullptr;
}

NetworkInterface* getNetifByID(Network_Interface_ID id) {
  if (LIKELY(id < ESP_NETIF_ID_MAX)) {
    return _interfaces[id];
  }
  return nullptr;
}

#if CONFIG_LWIP_HOOK_IP6_INPUT_CUSTOM
extern "C" int lwip_hook_ip6_input(struct pbuf* p, struct netif* inp) __attribute__((weak));
extern "C" int lwip_hook_ip6_input(struct pbuf* p, struct netif* inp) {
  if (ip6_addr_isany_val(inp->ip6_addr[0].u_addr.ip6)) {
    // We don't have an LL address -> eat this packet here, so it won't get accepted on input netif
    pbuf_free(p);
    return 1;
  }
  return 0;
}
#endif

static void _ip_event_cb(void* arg, esp_event_base_t event_base, int32_t event_id, void* event_data) {
  (void)arg;
  if (LIKELY(event_base == IP_EVENT)) {
    NetworkInterface* netif = nullptr;
    if (event_id == IP_EVENT_STA_GOT_IP || event_id == IP_EVENT_ETH_GOT_IP || event_id == IP_EVENT_PPP_GOT_IP) {
      ip_event_got_ip_t* event = static_cast<ip_event_got_ip_t*>(event_data);
      netif = getNetifByEspNetif(event->esp_netif);
    } else if (event_id == IP_EVENT_STA_LOST_IP || event_id == IP_EVENT_PPP_LOST_IP ||
               event_id == IP_EVENT_ETH_LOST_IP) {
      ip_event_got_ip_t* event = static_cast<ip_event_got_ip_t*>(event_data);
      netif = getNetifByEspNetif(event->esp_netif);
    } else if (event_id == IP_EVENT_GOT_IP6) {
      ip_event_got_ip6_t* event = static_cast<ip_event_got_ip6_t*>(event_data);
      netif = getNetifByEspNetif(event->esp_netif);
    } else if (event_id == IP_EVENT_AP_STAIPASSIGNED) {
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
      ip_event_ap_staipassigned_t* event = static_cast<ip_event_ap_staipassigned_t*>(event_data);
      netif = getNetifByEspNetif(event->esp_netif);
#else
      netif = getNetifByID(ESP_NETIF_ID_AP);
#endif
    }
    if (LIKELY(netif != nullptr)) {
      netif->_onIpEvent(event_id, event_data);
    }
  }
}

void NetworkInterface::_onIpEvent(int32_t event_id, void* event_data) {
  arduino_event_t arduino_event;
  arduino_event.event_id = ARDUINO_EVENT_MAX;
  if (event_id == _got_ip_event_id) {
    setStatusBits(ESP_NETIF_HAS_IP_BIT);
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    ip_event_got_ip_t* event = static_cast<ip_event_got_ip_t*>(event_data);
    log_v("%s Got %sIP: " IPSTR " MASK: " IPSTR " GW: " IPSTR, desc(), event->ip_changed ? "New " : "Same ",
          IP2STR(&event->ip_info.ip), IP2STR(&event->ip_info.netmask), IP2STR(&event->ip_info.gw));
#endif
    memcpy(&arduino_event.event_info.got_ip, event_data, sizeof(ip_event_got_ip_t));
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED
    if (_interface_id == ESP_NETIF_ID_STA) {
      arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_GOT_IP;
    } else
#endif
        if (_interface_id == ESP_NETIF_ID_PPP) {
      arduino_event.event_id = ARDUINO_EVENT_PPP_GOT_IP;
    } else if (_interface_id >= ESP_NETIF_ID_ETH && _interface_id < ESP_NETIF_ID_MAX) {
      arduino_event.event_id = ARDUINO_EVENT_ETH_GOT_IP;
    }
  } else if (event_id == _lost_ip_event_id) {
    clearStatusBits(ESP_NETIF_HAS_IP_BIT);
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    log_v("%s Lost IP", desc());
#endif
    memcpy(&arduino_event.event_info.lost_ip, event_data, sizeof(ip_event_got_ip_t));
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED
    if (_interface_id == ESP_NETIF_ID_STA) {
      arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_LOST_IP;
    } else
#endif
        if (_interface_id == ESP_NETIF_ID_PPP) {
      arduino_event.event_id = ARDUINO_EVENT_PPP_LOST_IP;
    } else if (_interface_id >= ESP_NETIF_ID_ETH && _interface_id < ESP_NETIF_ID_MAX) {
      arduino_event.event_id = ARDUINO_EVENT_ETH_LOST_IP;
    }
#if CONFIG_LWIP_IPV6
  } else if (event_id == IP_EVENT_GOT_IP6) {
    ip_event_got_ip6_t* event = static_cast<ip_event_got_ip6_t*>(event_data);
    const esp_ip6_addr_type_t addr_type = esp_netif_ip6_get_addr_type(&event->ip6_info.ip);
    if (addr_type == ESP_IP6_ADDR_IS_GLOBAL) {
      setStatusBits(ESP_NETIF_HAS_GLOBAL_IP6_BIT);
    } else if (addr_type == ESP_IP6_ADDR_IS_LINK_LOCAL) {
      setStatusBits(ESP_NETIF_HAS_LOCAL_IP6_BIT);
    }
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    static const char* addr_types[] = {"UNKNOWN",    "GLOBAL",       "LINK_LOCAL",
                                       "SITE_LOCAL", "UNIQUE_LOCAL", "IPV4_MAPPED_IPV6"};
    log_v("IF %s Got IPv6: Interface: %d, IP Index: %d, Type: %s, Zone: %u, Address: " IPV6STR, desc(), _interface_id,
          event->ip_index, addr_types[addr_type], event->ip6_info.ip.zone, IPV62STR(event->ip6_info.ip));
#endif
    memcpy(&arduino_event.event_info.got_ip6, event_data, sizeof(ip_event_got_ip6_t));
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED
    if (_interface_id == ESP_NETIF_ID_STA) {
      arduino_event.event_id = ARDUINO_EVENT_WIFI_STA_GOT_IP6;
    } else if (_interface_id == ESP_NETIF_ID_AP) {
      arduino_event.event_id = ARDUINO_EVENT_WIFI_AP_GOT_IP6;
    } else
#endif
        if (_interface_id == ESP_NETIF_ID_PPP) {
      arduino_event.event_id = ARDUINO_EVENT_PPP_GOT_IP6;
    } else if (_interface_id >= ESP_NETIF_ID_ETH && _interface_id < ESP_NETIF_ID_MAX) {
      arduino_event.event_id = ARDUINO_EVENT_ETH_GOT_IP6;
    }
#endif /* CONFIG_LWIP_IPV6 */
#if SOC_WIFI_SUPPORTED || CONFIG_ESP_HOSTED_ENABLED
  } else if (event_id == IP_EVENT_AP_STAIPASSIGNED && _interface_id == ESP_NETIF_ID_AP) {
    setStatusBits(ESP_NETIF_HAS_IP_BIT);
#if ARDUHAL_LOG_LEVEL >= ARDUHAL_LOG_LEVEL_VERBOSE
    ip_event_ap_staipassigned_t* event = static_cast<ip_event_ap_staipassigned_t*>(event_data);
    log_v("%s Assigned IP: " IPSTR " to MAC: %02X:%02X:%02X:%02X:%02X:%02X", desc(), IP2STR(&event->ip), event->mac[0],
          event->mac[1], event->mac[2], event->mac[3], event->mac[4], event->mac[5]);
#endif
    arduino_event.event_id = ARDUINO_EVENT_WIFI_AP_STAIPASSIGNED;
    memcpy(&arduino_event.event_info.wifi_ap_staipassigned, event_data, sizeof(ip_event_ap_staipassigned_t));
#endif
  }

  if (arduino_event.event_id < ARDUINO_EVENT_MAX) {
    Network.postEvent(&arduino_event);
  }
}

NetworkInterface::NetworkInterface()
    : _esp_netif(nullptr), _interface_event_group(nullptr), _initial_bits(0), _got_ip_event_id(-1),
      _lost_ip_event_id(-1), _interface_id(ESP_NETIF_ID_MAX) {}

NetworkInterface::~NetworkInterface() {
  destroyNetif();
}

IPAddress NetworkInterface::calculateNetworkID(IPAddress ip, IPAddress subnet) const {
  return IPAddress(static_cast<uint32_t>(ip) & static_cast<uint32_t>(subnet));
}

IPAddress NetworkInterface::calculateBroadcast(IPAddress ip, IPAddress subnet) const {
  return IPAddress(static_cast<uint32_t>(ip) | ~static_cast<uint32_t>(subnet));
}

uint8_t NetworkInterface::calculateSubnetCIDR(IPAddress subnetMask) const {
  return static_cast<uint8_t>(__builtin_popcount(static_cast<uint32_t>(subnetMask)));
}

int NetworkInterface::setStatusBits(int bits) {
  if (UNLIKELY(!_interface_event_group)) {
    _initial_bits |= bits;
    return _initial_bits;
  }
  return static_cast<int>(xEventGroupSetBits(_interface_event_group, static_cast<EventBits_t>(bits)));
}

int NetworkInterface::clearStatusBits(int bits) {
  if (UNLIKELY(!_interface_event_group)) {
    _initial_bits &= ~bits;
    return _initial_bits;
  }
  return static_cast<int>(xEventGroupClearBits(_interface_event_group, static_cast<EventBits_t>(bits)));
}

int NetworkInterface::getStatusBits() const {
  if (UNLIKELY(!_interface_event_group)) {
    return _initial_bits;
  }
  return static_cast<int>(xEventGroupGetBits(_interface_event_group));
}

int NetworkInterface::waitStatusBits(int bits, uint32_t timeout_ms) const {
  if (UNLIKELY(!_interface_event_group)) {
    return 0;
  }
  return static_cast<int>(xEventGroupWaitBits(_interface_event_group,         // The event group being tested.
                                              static_cast<EventBits_t>(bits), // Bits to wait for.
                                              pdFALSE,                        // Do not clear bits before returning.
                                              pdTRUE,                         // Wait for all bits.
                                              pdMS_TO_TICKS(timeout_ms)) &
                          static_cast<EventBits_t>(bits));
}

void NetworkInterface::destroyNetif() {
  if (_ip_ev_instance != nullptr) {
    bool do_not_unreg_ev_handler = false;
    for (int i = 0; i < ESP_NETIF_ID_MAX; ++i) {
      if (_interfaces[i] != nullptr && _interfaces[i] != this) {
        do_not_unreg_ev_handler = true;
        break;
      }
    }
    if (!do_not_unreg_ev_handler) {
      if (esp_event_handler_instance_unregister(IP_EVENT, ESP_EVENT_ANY_ID, _ip_ev_instance) == ESP_OK) {
        _ip_ev_instance = nullptr;
        log_v("Unregistered event handler");
      } else {
        log_e("Failed to unregister event handler");
      }
    }
  }
  if (_esp_netif != nullptr) {
    esp_netif_destroy(_esp_netif);
    _esp_netif = nullptr;
  }
  if (_interface_event_group != nullptr) {
    vEventGroupDelete(_interface_event_group);
    _interface_event_group = nullptr;
    _initial_bits = 0;
  }
  for (int i = 0; i < ESP_NETIF_ID_MAX; ++i) {
    if (_interfaces[i] == this) {
      _interfaces[i] = nullptr;
      break;
    }
  }
}

bool NetworkInterface::initNetif(Network_Interface_ID interface_id) {
  if (_esp_netif == nullptr || interface_id >= ESP_NETIF_ID_MAX) {
    return false;
  }
  _interface_id = interface_id;
  _got_ip_event_id = esp_netif_get_event_id(_esp_netif, ESP_NETIF_IP_EVENT_GOT_IP);
  _lost_ip_event_id = esp_netif_get_event_id(_esp_netif, ESP_NETIF_IP_EVENT_LOST_IP);
  _interfaces[_interface_id] = this;

  if (_interface_event_group == nullptr) {
    _interface_event_group = xEventGroupCreate();
    if (!_interface_event_group) {
      log_e("Interface Event Group Create Failed!");
      return false;
    }
    setStatusBits(_initial_bits);
  }

  if (_ip_ev_instance == nullptr &&
      esp_event_handler_instance_register(IP_EVENT, ESP_EVENT_ANY_ID, &_ip_event_cb, nullptr, &_ip_ev_instance)) {
    log_e("event_handler_instance_register for IP_EVENT Failed!");
    return false;
  }
  return true;
}

bool NetworkInterface::started() const {
  return (getStatusBits() & ESP_NETIF_STARTED_BIT) != 0;
}

bool NetworkInterface::connected() const {
  return (getStatusBits() & ESP_NETIF_CONNECTED_BIT) != 0;
}

bool NetworkInterface::hasIP() const {
  return (getStatusBits() & (ESP_NETIF_HAS_IP_BIT | ESP_NETIF_HAS_STATIC_IP_BIT)) != 0;
}

bool NetworkInterface::hasLinkLocalIPv6() const {
  return (getStatusBits() & ESP_NETIF_HAS_LOCAL_IP6_BIT) != 0;
}

bool NetworkInterface::hasGlobalIPv6() const {
  return (getStatusBits() & ESP_NETIF_HAS_GLOBAL_IP6_BIT) != 0;
}

bool NetworkInterface::enableIPv6(bool en) {
#if CONFIG_LWIP_IPV6
  if (en) {
    setStatusBits(ESP_NETIF_WANT_IP6_BIT);
    if (_esp_netif != nullptr && connected()) {
      // If we are already connected, try to enable IPv6 immediately
      esp_err_t err = esp_netif_create_ip6_linklocal(_esp_netif);
      if (err != ESP_OK) {
        log_e("Failed to enable IPv6 Link Local on %s: [%d] %s", desc(), err, esp_err_to_name(err));
      } else {
        log_v("Enabled IPv6 Link Local on %s", desc());
      }
    }
  } else {
    clearStatusBits(ESP_NETIF_WANT_IP6_BIT);
  }
  return true;
#else
  (void)en;
  return false;
#endif
}

bool NetworkInterface::dnsIP(uint8_t dns_no, IPAddress ip) {
  if (_esp_netif == nullptr || dns_no >= ESP_NETIF_DNS_MAX) {
    return false;
  }
  esp_netif_flags_t flags = esp_netif_get_flags(_esp_netif);
  if ((flags & ESP_NETIF_DHCP_SERVER) && dns_no > 0) {
    log_e("Server interfaces can have only one DNS server.");
    return false;
  }
  esp_netif_dns_info_t d = {};
  d.ip.type = IPADDR_TYPE_V4;
  d.ip.u_addr.ip4.addr = static_cast<uint32_t>(ip);
  return esp_netif_set_dns_info(_esp_netif, static_cast<esp_netif_dns_type_t>(dns_no), &d) == ESP_OK;
}

bool NetworkInterface::config(IPAddress local_ip, IPAddress gateway, IPAddress subnet, IPAddress dns1, IPAddress dns2,
                              IPAddress dns3) {
  if (_esp_netif == nullptr) {
    return false;
  }
  esp_err_t err = ESP_OK;
  esp_netif_ip_info_t info = {};
  esp_netif_dns_info_t d1 = {};
  esp_netif_dns_info_t d2 = {};
  esp_netif_dns_info_t d3 = {};
  d1.ip.type = IPADDR_TYPE_V4;
  d2.ip.type = IPADDR_TYPE_V4;
  d3.ip.type = IPADDR_TYPE_V4;

  if (static_cast<uint32_t>(local_ip) != 0U) {
    info.ip.addr = static_cast<uint32_t>(local_ip);
    info.gw.addr = static_cast<uint32_t>(gateway);
    info.netmask.addr = static_cast<uint32_t>(subnet);
    d1.ip.u_addr.ip4.addr = static_cast<uint32_t>(dns1);
    d2.ip.u_addr.ip4.addr = static_cast<uint32_t>(dns2);
    d3.ip.u_addr.ip4.addr = static_cast<uint32_t>(dns3);
  }

  esp_netif_flags_t flags = esp_netif_get_flags(_esp_netif);
  if (flags & ESP_NETIF_DHCP_SERVER) {
    // Set DNS Server
    if (d2.ip.u_addr.ip4.addr != 0U) {
      err = esp_netif_set_dns_info(_esp_netif, ESP_NETIF_DNS_MAIN, &d2);
      if (err) {
        log_e("Netif Set DNS Info Failed! 0x%04x: %s", err, esp_err_to_name(err));
        return false;
      }
    }

    // Stop DHCPS
    err = esp_netif_dhcps_stop(_esp_netif);
    if (err && err != ESP_ERR_ESP_NETIF_DHCP_ALREADY_STOPPED) {
      log_e("DHCPS Stop Failed! 0x%04x: %s", err, esp_err_to_name(err));
      return false;
    }

    // Set IPv4, Netmask, Gateway
    err = esp_netif_set_ip_info(_esp_netif, &info);
    if (err) {
      log_e("Netif Set IP Failed! 0x%04x: %s", err, esp_err_to_name(err));
      return false;
    }

    dhcps_lease_t lease = {};
    lease.enable = true;
    const uint8_t CIDR = calculateSubnetCIDR(subnet);
    log_v("SoftAP: %s | Gateway: %s | DHCP Start: %s | Netmask: %s", local_ip.toString().c_str(),
          gateway.toString().c_str(), dns1.toString().c_str(), subnet.toString().c_str());
    if (CIDR > 28 || CIDR < 24) {
      log_e("Bad netmask. It must be from /24 to /28 (255.255.255. 0<->240)");
      return false;
    }
    const uint32_t netmask = network_asm::fastByteSwap32(info.netmask.addr);
    const uint32_t ap_ipaddr = network_asm::fastByteSwap32(info.ip.addr);
    uint32_t dhcp_ipaddr = network_asm::fastByteSwap32(static_cast<uint32_t>(dns1));
    dhcp_ipaddr = (dhcp_ipaddr == 0U) ? (ap_ipaddr + 1U) : dhcp_ipaddr;
    const uint32_t leaseStartMax = ~netmask - 10U;
    // there will be 10 addresses for DHCP to lease
    lease.start_ip.addr = dhcp_ipaddr;
    lease.end_ip.addr = lease.start_ip.addr + 10U;
    // Check if local_ip is in the same subnet as the dhcp leasing range initial address
    if ((ap_ipaddr & netmask) != (dhcp_ipaddr & netmask)) {
      log_e("The AP IP address (%s) and the DHCP start address (%s) must be in the same subnet",
            local_ip.toString().c_str(), IPAddress(network_asm::fastByteSwap32(dhcp_ipaddr)).toString().c_str());
      return false;
    }
    // prevents DHCP lease range to overflow subnet range
    if ((dhcp_ipaddr & ~netmask) >= leaseStartMax) {
      lease.start_ip.addr = (dhcp_ipaddr & netmask) + 1U;
      lease.end_ip.addr = lease.start_ip.addr + 10U;
      log_w("DHCP Lease out of range - Changing DHCP leasing start to %s",
            IPAddress(network_asm::fastByteSwap32(lease.start_ip.addr)).toString().c_str());
    }
    // Check if local_ip is within DHCP range
    if (ap_ipaddr >= lease.start_ip.addr && ap_ipaddr <= lease.end_ip.addr) {
      log_e("The AP IP address (%s) can't be within the DHCP range (%s -- %s)", local_ip.toString().c_str(),
            IPAddress(network_asm::fastByteSwap32(lease.start_ip.addr)).toString().c_str(),
            IPAddress(network_asm::fastByteSwap32(lease.end_ip.addr)).toString().c_str());
      return false;
    }
    // Check if gateway is within DHCP range
    const uint32_t gw_ipaddr = network_asm::fastByteSwap32(info.gw.addr);
    const bool gw_in_same_subnet = (gw_ipaddr & netmask) == (ap_ipaddr & netmask);
    if (gw_in_same_subnet && gw_ipaddr >= lease.start_ip.addr && gw_ipaddr <= lease.end_ip.addr) {
      log_e("The GatewayP address (%s) can't be within the DHCP range (%s -- %s)", gateway.toString().c_str(),
            IPAddress(network_asm::fastByteSwap32(lease.start_ip.addr)).toString().c_str(),
            IPAddress(network_asm::fastByteSwap32(lease.end_ip.addr)).toString().c_str());
      return false;
    }
    // revert back byte order of DHCP lease range
    lease.start_ip.addr = network_asm::fastByteSwap32(lease.start_ip.addr);
    lease.end_ip.addr = network_asm::fastByteSwap32(lease.end_ip.addr);
    log_v("DHCP Server Range: %s to %s", IPAddress(lease.start_ip.addr).toString().c_str(),
          IPAddress(lease.end_ip.addr).toString().c_str());
    err = esp_netif_dhcps_option(_esp_netif, ESP_NETIF_OP_SET, ESP_NETIF_REQUESTED_IP_ADDRESS, &lease,
                                 sizeof(dhcps_lease_t));
    if (err) {
      log_e("DHCPS Set Lease Failed! 0x%04x: %s", err, esp_err_to_name(err));
      return false;
    }

    // Offer DNS to DHCP clients
    if (d2.ip.u_addr.ip4.addr != 0U) {
      dhcps_offer_t dhcps_dns_value = OFFER_DNS;
      err = esp_netif_dhcps_option(_esp_netif, ESP_NETIF_OP_SET, ESP_NETIF_DOMAIN_NAME_SERVER, &dhcps_dns_value,
                                   sizeof(dhcps_dns_value));
      if (err) {
        log_e("Netif Set DHCP Option Failed! 0x%04x: %s", err, esp_err_to_name(err));
        return false;
      }
    }

    // Start DHCPS
    err = esp_netif_dhcps_start(_esp_netif);
    if (err) {
      log_e("DHCPS Start Failed! 0x%04x: %s", err, esp_err_to_name(err));
      return false;
    }
  } else {
    // Stop DHCPC
    err = esp_netif_dhcpc_stop(_esp_netif);
    if (err != ESP_OK && err != ESP_ERR_ESP_NETIF_DHCP_ALREADY_STOPPED) {
      log_e("DHCP could not be stopped! Error: 0x%04x: %s", err, esp_err_to_name(err));
      return false;
    }

    clearStatusBits(ESP_NETIF_HAS_IP_BIT | ESP_NETIF_HAS_STATIC_IP_BIT);

    // Set IPv4, Netmask, Gateway
    err = esp_netif_set_ip_info(_esp_netif, &info);
    if (err != ERR_OK) {
      log_e("ETH IP could not be configured! Error: 0x%04x: %s", err, esp_err_to_name(err));
      return false;
    }

    // Set DNS Servers
    esp_netif_set_dns_info(_esp_netif, ESP_NETIF_DNS_MAIN, &d1);
    esp_netif_set_dns_info(_esp_netif, ESP_NETIF_DNS_BACKUP, &d2);
    esp_netif_set_dns_info(_esp_netif, ESP_NETIF_DNS_FALLBACK, &d3);

    // Start DHCPC if no static IP was set
    if (info.ip.addr == 0U) {
      err = esp_netif_dhcpc_start(_esp_netif);
      if (err != ESP_OK && err != ESP_ERR_ESP_NETIF_DHCP_ALREADY_STARTED) {
        log_w("DHCP could not be started! Error: 0x%04x: %s", err, esp_err_to_name(err));
        return false;
      }
    } else {
      setStatusBits(ESP_NETIF_HAS_STATIC_IP_BIT);
    }
  }

  return true;
}

const char* NetworkInterface::getHostname() const {
  if (_esp_netif == nullptr) {
    return "";
  }
  const char* hostname = nullptr;
  if (esp_netif_get_hostname(_esp_netif, &hostname)) {
    return nullptr;
  }
  return hostname;
}

bool NetworkInterface::setHostname(const char* hostname) const {
  if (_esp_netif == nullptr) {
    return false;
  }
  return esp_netif_set_hostname(_esp_netif, hostname) == 0;
}

bool NetworkInterface::linkUp() const {
  if (_esp_netif == nullptr) {
    return false;
  }
  return esp_netif_is_netif_up(_esp_netif);
}

const char* NetworkInterface::ifkey(void) const {
  if (_esp_netif == nullptr) {
    return "";
  }
  return esp_netif_get_ifkey(_esp_netif);
}

const char* NetworkInterface::desc(void) const {
  if (_esp_netif == nullptr) {
    return "";
  }
  return esp_netif_get_desc(_esp_netif);
}

String NetworkInterface::impl_name(void) const {
  if (_esp_netif == nullptr) {
    return String("");
  }
  char netif_name[8] = {};
  const esp_err_t err = esp_netif_get_netif_impl_name(_esp_netif, netif_name);
  if (err != ESP_OK) {
    log_e("Failed to get netif impl_name: 0x%04x %s", err, esp_err_to_name(err));
    return String("");
  }
  return String(netif_name);
}

int NetworkInterface::impl_index() const {
  if (_esp_netif == nullptr) {
    return -1;
  }
  return esp_netif_get_netif_impl_index(_esp_netif);
}

int NetworkInterface::getRoutePrio() const {
  if (_esp_netif == nullptr) {
    return -1;
  }
  return esp_netif_get_route_prio(_esp_netif);
}

#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 5, 0)
int NetworkInterface::setRoutePrio(int prio) {
  if (_esp_netif == nullptr) {
    return -1;
  }
  return esp_netif_set_route_prio(_esp_netif, prio);
}
#endif

bool NetworkInterface::setDefault() {
  if (_esp_netif == nullptr) {
    return false;
  }
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  const esp_err_t err = esp_netif_set_default_netif(_esp_netif);
  if (err != ESP_OK) {
    log_e("Failed to set default netif: 0x%04x %s", err, esp_err_to_name(err));
    return false;
  }
#endif
  return true;
}

bool NetworkInterface::isDefault() const {
  if (_esp_netif == nullptr) {
    return false;
  }
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  return esp_netif_get_default_netif() == _esp_netif;
#else
  return _interface_id == ESP_NETIF_ID_STA;
#endif
}

uint8_t* NetworkInterface::macAddress(uint8_t* mac) const {
  if (!mac || _esp_netif == nullptr || _interface_id == ESP_NETIF_ID_PPP) {
    return nullptr;
  }
  const esp_err_t err = esp_netif_get_mac(_esp_netif, mac);
  if (err != ESP_OK) {
    log_e("Failed to get netif mac: 0x%04x %s", err, esp_err_to_name(err));
    return nullptr;
  }
  return mac;
}

String NetworkInterface::macAddress(void) const {
  uint8_t mac[6] = {0, 0, 0, 0, 0, 0};
  char macStr[18];
  macAddress(mac);
  network_asm::formatMacHex(mac, macStr);
  return String(macStr);
}

IPAddress NetworkInterface::localIP() const {
  if (_esp_netif == nullptr) {
    return IPAddress();
  }
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(_esp_netif, &ip)) {
    return IPAddress();
  }
  return IPAddress(ip.ip.addr);
}

IPAddress NetworkInterface::subnetMask() const {
  if (_esp_netif == nullptr) {
    return IPAddress();
  }
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(_esp_netif, &ip)) {
    return IPAddress();
  }
  return IPAddress(ip.netmask.addr);
}

IPAddress NetworkInterface::gatewayIP() const {
  if (_esp_netif == nullptr) {
    return IPAddress();
  }
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(_esp_netif, &ip)) {
    return IPAddress();
  }
  return IPAddress(ip.gw.addr);
}

IPAddress NetworkInterface::dnsIP(uint8_t dns_no) const {
  if (_esp_netif == nullptr || dns_no >= ESP_NETIF_DNS_MAX) {
    return IPAddress();
  }
  esp_netif_dns_info_t d;
  if (esp_netif_get_dns_info(_esp_netif, static_cast<esp_netif_dns_type_t>(dns_no), &d) != ESP_OK) {
    return IPAddress();
  }
  if (d.ip.type == ESP_IPADDR_TYPE_V6) {
    const uint32_t addr0 = esp_netif_htonl(d.ip.u_addr.ip6.addr[0]);
    const uint32_t addr1 = esp_netif_htonl(d.ip.u_addr.ip6.addr[1]);
    const uint32_t addr2 = esp_netif_htonl(d.ip.u_addr.ip6.addr[2]);
    const uint32_t addr3 = esp_netif_htonl(d.ip.u_addr.ip6.addr[3]);
    return IPAddress(static_cast<uint8_t>((addr0 >> 24) & 0xFFU), static_cast<uint8_t>((addr0 >> 16) & 0xFFU),
                     static_cast<uint8_t>((addr0 >> 8) & 0xFFU), static_cast<uint8_t>(addr0 & 0xFFU),
                     static_cast<uint8_t>((addr1 >> 24) & 0xFFU), static_cast<uint8_t>((addr1 >> 16) & 0xFFU),
                     static_cast<uint8_t>((addr1 >> 8) & 0xFFU), static_cast<uint8_t>(addr1 & 0xFFU),
                     static_cast<uint8_t>((addr2 >> 24) & 0xFFU), static_cast<uint8_t>((addr2 >> 16) & 0xFFU),
                     static_cast<uint8_t>((addr2 >> 8) & 0xFFU), static_cast<uint8_t>(addr2 & 0xFFU),
                     static_cast<uint8_t>((addr3 >> 24) & 0xFFU), static_cast<uint8_t>((addr3 >> 16) & 0xFFU),
                     static_cast<uint8_t>((addr3 >> 8) & 0xFFU), static_cast<uint8_t>(addr3 & 0xFFU),
                     d.ip.u_addr.ip6.zone);
  }
  return IPAddress(d.ip.u_addr.ip4.addr);
}

IPAddress NetworkInterface::broadcastIP() const {
  if (_esp_netif == nullptr) {
    return IPAddress();
  }
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(_esp_netif, &ip)) {
    return IPAddress();
  }
  return calculateBroadcast(IPAddress(ip.gw.addr), IPAddress(ip.netmask.addr));
}

IPAddress NetworkInterface::networkID() const {
  if (_esp_netif == nullptr) {
    return IPAddress();
  }
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(_esp_netif, &ip)) {
    return IPAddress();
  }
  return calculateNetworkID(IPAddress(ip.gw.addr), IPAddress(ip.netmask.addr));
}

uint8_t NetworkInterface::subnetCIDR() const {
  if (_esp_netif == nullptr) {
    return 0U;
  }
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(_esp_netif, &ip)) {
    return 0U;
  }
  return calculateSubnetCIDR(IPAddress(ip.netmask.addr));
}

#if CONFIG_LWIP_IPV6
IPAddress NetworkInterface::linkLocalIPv6() const {
  if (_esp_netif == nullptr) {
    return IPAddress(IPv6);
  }
  esp_ip6_addr_t addr = {};
  if (esp_netif_get_ip6_linklocal(_esp_netif, &addr)) {
    return IPAddress(IPv6);
  }
  return IPAddress(IPv6, reinterpret_cast<const uint8_t*>(addr.addr), addr.zone);
}

IPAddress NetworkInterface::globalIPv6() const {
  if (_esp_netif == nullptr) {
    return IPAddress(IPv6);
  }
  esp_ip6_addr_t addr = {};
  if (esp_netif_get_ip6_global(_esp_netif, &addr)) {
    return IPAddress(IPv6);
  }
  return IPAddress(IPv6, reinterpret_cast<const uint8_t*>(addr.addr), addr.zone);
}
#endif

size_t NetworkInterface::printTo(Print& out) const {
  size_t bytes = 0U;
  if (_esp_netif == nullptr) {
    return bytes;
  }
  if (isDefault()) {
    bytes += out.print("*");
  }
  const char* dscr = esp_netif_get_desc(_esp_netif);
  if (dscr != nullptr) {
    bytes += out.print(dscr);
  }
  bytes += out.print(":");
  if (esp_netif_is_netif_up(_esp_netif)) {
    bytes += out.print(" <UP");
  } else {
    bytes += out.print(" <DOWN");
  }
  bytes += printDriverInfo(out);
  bytes += out.print(">");

  bytes += out.print(" (");
  const esp_netif_flags_t flags = esp_netif_get_flags(_esp_netif);
  if (flags & ESP_NETIF_DHCP_CLIENT) {
    bytes += out.print("DHCPC");
    if (getStatusBits() & ESP_NETIF_HAS_STATIC_IP_BIT) {
      bytes += out.print("_OFF");
    }
  }
  if (flags & ESP_NETIF_DHCP_SERVER) {
    bytes += out.print("DHCPS");
  }
  if (flags & ESP_NETIF_FLAG_AUTOUP) {
    bytes += out.print(",AUTOUP");
  }
  if (flags & ESP_NETIF_FLAG_GARP) {
    bytes += out.print(",GARP");
  }
  if (flags & ESP_NETIF_FLAG_EVENT_IP_MODIFIED) {
    bytes += out.print(",IP_MOD");
  }
  if (flags & ESP_NETIF_FLAG_IS_PPP) {
    bytes += out.print(",PPP");
  }
#ifdef ESP_NETIF_FLAG_IS_BRIDGE
  if (flags & ESP_NETIF_FLAG_IS_BRIDGE) {
    bytes += out.print(",BRIDGE");
  }
#endif
  if (flags & ESP_NETIF_FLAG_MLDV6_REPORT) {
    bytes += out.print(",V6_REP");
  }
  bytes += out.print(")");

  bytes += out.print(" PRIO: ");
  bytes += out.print(getRoutePrio());
  bytes += out.println("");

  bytes += out.print("      ");
  bytes += out.print("ether ");
  bytes += out.print(macAddress());
  bytes += out.println();

  bytes += out.print("      ");
  bytes += out.print("inet ");
  bytes += out.print(localIP());
  bytes += out.print(" netmask ");
  bytes += out.print(subnetMask());
  bytes += out.print(" broadcast ");
  bytes += out.print(broadcastIP());
  bytes += out.println();

  bytes += out.print("      ");
  bytes += out.print("gateway ");
  bytes += out.print(gatewayIP());
  bytes += out.print(" dns ");
  bytes += out.print(dnsIP());
  bytes += out.println();

#if CONFIG_LWIP_IPV6
  static const char* types[] = {"UNKNOWN", "GLOBAL", "LINK_LOCAL", "SITE_LOCAL", "UNIQUE_LOCAL", "IPV4_MAPPED_IPV6"};
  esp_ip6_addr_t if_ip6[CONFIG_LWIP_IPV6_NUM_ADDRESSES];
  const int v6addrs = esp_netif_get_all_ip6(_esp_netif, if_ip6);
  for (int i = 0; i < v6addrs; ++i) {
    bytes += out.print("      ");
    bytes += out.print("inet6 ");
    bytes += IPAddress(IPv6, reinterpret_cast<const uint8_t*>(if_ip6[i].addr), if_ip6[i].zone).printTo(out, true);
    bytes += out.print(" type ");
    bytes += out.print(types[esp_netif_ip6_get_addr_type(&if_ip6[i])]);
    bytes += out.println();
  }
#endif

  return bytes;
}
