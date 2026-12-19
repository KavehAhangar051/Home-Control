/*
  Udp.cpp - UDP class for Raspberry Pi
  Copyright (c) 2016 Hristo Gochkov  All right reserved.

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
*/

#include "NetworkUdp.h"
#include "NetworkManager.h"
#include "NetworkAsm.h"
#include <lwip/sockets.h>
#include <lwip/netdb.h>
#include <errno.h>

#undef write
#undef read

static constexpr size_t kUdpMaxPacketSize = 1460U;

NetworkUDP::NetworkUDP()
    : udp_server(-1), multicast_ip(), remote_ip(), server_port(0), remote_port(0), tx_buffer(nullptr),
      tx_buffer_len(0U), rx_buffer(nullptr), rx_buffer_len(0U), rx_buffer_pos(0U) {}

NetworkUDP::~NetworkUDP() {
  stop();
}

uint8_t NetworkUDP::begin(IPAddress address, uint16_t port) {
  stop();

  server_port = port;

  tx_buffer = static_cast<char*>(malloc(kUdpMaxPacketSize));
  if (UNLIKELY(!tx_buffer)) {
    log_e("could not create tx buffer: %d", errno);
    return 0;
  }
  tx_buffer_len = 0U;

#if LWIP_IPV6
  if ((udp_server = socket((address.type() == IPv6) ? AF_INET6 : AF_INET, SOCK_DGRAM, 0)) == -1) {
#else
  if ((udp_server = socket(AF_INET, SOCK_DGRAM, 0)) == -1) {
#endif
    log_e("could not create socket: %d", errno);
    stop();
    return 0;
  }

  int yes = 1;
  if (setsockopt(udp_server, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes)) < 0) {
    log_e("could not set socket option: %d", errno);
    stop();
    return 0;
  }

  struct sockaddr_storage serveraddr = {};
  size_t sock_size = 0U;
#if LWIP_IPV6
  if (address.type() == IPv6) {
    struct sockaddr_in6* tmpaddr = reinterpret_cast<struct sockaddr_in6*>(&serveraddr);
    ip_addr_t addr;
    address.to_ip_addr_t(&addr);
    tmpaddr->sin6_family = AF_INET6;
    tmpaddr->sin6_port = htons(server_port);
    tmpaddr->sin6_scope_id = addr.u_addr.ip6.zone;
    inet6_addr_from_ip6addr(&tmpaddr->sin6_addr, ip_2_ip6(&addr));
    tmpaddr->sin6_flowinfo = 0;
    sock_size = sizeof(sockaddr_in6);
  } else
#endif
  {
    struct sockaddr_in* tmpaddr = reinterpret_cast<struct sockaddr_in*>(&serveraddr);
    tmpaddr->sin_family = AF_INET;
    tmpaddr->sin_port = htons(server_port);
    tmpaddr->sin_addr.s_addr = static_cast<in_addr_t>(address);
    sock_size = sizeof(sockaddr_in);
  }
  if (bind(udp_server, reinterpret_cast<sockaddr*>(&serveraddr), sock_size) == -1) {
    log_e("could not bind socket: %d", errno);
    stop();
    return 0;
  }
  fcntl(udp_server, F_SETFL, O_NONBLOCK);
  return 1;
}

uint8_t NetworkUDP::begin(uint16_t p) {
  return begin(IPAddress(), p);
}

uint8_t NetworkUDP::beginMulticast(IPAddress address, uint16_t p) {
  if (begin(IPAddress(), p)) {
    ip_addr_t addr;
    address.to_ip_addr_t(&addr);
    if (ip_addr_ismulticast(&addr)) {
#if LWIP_IPV6
      if (address.type() == IPv6) {
        struct ipv6_mreq mreq = {};
        bool joined = false;
        inet6_addr_from_ip6addr(&mreq.ipv6mr_multiaddr, ip_2_ip6(&addr));

        // iterate on each interface
        for (netif* intf = netif_list; intf != nullptr; intf = intf->next) {
          mreq.ipv6mr_interface = intf->num + 1;
          if (intf->name[0] != 'l' || intf->name[1] != 'o') { // skip 'lo' local interface
            const int ret = setsockopt(udp_server, IPPROTO_IPV6, IPV6_JOIN_GROUP, &mreq, sizeof(mreq));
            if (ret >= 0) {
              joined = true;
            }
          }
        }
        if (!joined) {
          log_e("could not join igmp: %d", errno);
          stop();
          return 0;
        }
      } else
#endif
      {
        struct ip_mreq mreq = {};
        mreq.imr_multiaddr.s_addr = static_cast<in_addr_t>(address);
        mreq.imr_interface.s_addr = INADDR_ANY;
        if (setsockopt(udp_server, IPPROTO_IP, IP_ADD_MEMBERSHIP, &mreq, sizeof(mreq)) < 0) {
          log_e("could not join igmp: %d", errno);
          stop();
          return 0;
        }
      }
      multicast_ip = address;
      return 1;
    }
  }
  return 0;
}

void NetworkUDP::stop() {
  if (tx_buffer) {
    free(tx_buffer);
    tx_buffer = nullptr;
  }
  tx_buffer_len = 0U;
  if (rx_buffer) {
    free(rx_buffer);
    rx_buffer = nullptr;
  }
  rx_buffer_len = 0U;
  rx_buffer_pos = 0U;
  if (udp_server == -1) {
    return;
  }
  ip_addr_t addr;
  multicast_ip.to_ip_addr_t(&addr);
  if (!ip_addr_isany(&addr)) {
#if LWIP_IPV6
    if (multicast_ip.type() == IPv6) {
      struct ipv6_mreq mreq = {};
      inet6_addr_from_ip6addr(&mreq.ipv6mr_multiaddr, ip_2_ip6(&addr));

      // iterate on each interface
      for (netif* intf = netif_list; intf != nullptr; intf = intf->next) {
        mreq.ipv6mr_interface = intf->num + 1;
        if (intf->name[0] != 'l' || intf->name[1] != 'o') { // skip 'lo' local interface
          setsockopt(udp_server, IPPROTO_IPV6, IPV6_LEAVE_GROUP, &mreq, sizeof(mreq));
        }
      }
    } else
#endif
    {
      struct ip_mreq mreq = {};
      mreq.imr_multiaddr.s_addr = static_cast<in_addr_t>(multicast_ip);
      mreq.imr_interface.s_addr = static_cast<in_addr_t>(0);
      setsockopt(udp_server, IPPROTO_IP, IP_DROP_MEMBERSHIP, &mreq, sizeof(mreq));
    }
    multicast_ip = IPAddress();
  }
  close(udp_server);
  udp_server = -1;
}

int NetworkUDP::beginMulticastPacket() {
  if (!server_port || multicast_ip == IPAddress()) {
    return 0;
  }
  remote_ip = multicast_ip;
  remote_port = server_port;
  return beginPacket();
}

int NetworkUDP::beginPacket() {
  if (UNLIKELY(!remote_port)) {
    return 0;
  }

  // allocate tx_buffer if necessary
  if (UNLIKELY(!tx_buffer)) {
    tx_buffer = static_cast<char*>(malloc(kUdpMaxPacketSize));
    if (UNLIKELY(!tx_buffer)) {
      log_e("could not create tx buffer: %d", errno);
      return 0;
    }
  }
  tx_buffer_len = 0U;

  // check whether socket is already open
  if (LIKELY(udp_server != -1)) {
    return 1;
  }

  if ((udp_server = socket(AF_INET, SOCK_DGRAM, 0)) == -1) {
    log_e("could not create socket: %d", errno);
    return 0;
  }

  fcntl(udp_server, F_SETFL, O_NONBLOCK);

  return 1;
}

int NetworkUDP::beginPacket(IPAddress ip, uint16_t port) {
  remote_ip = ip;
  remote_port = port;
  return beginPacket();
}

int NetworkUDP::beginPacket(const char* host, uint16_t port) {
  IPAddress resolvedIp;
  if (UNLIKELY(Network.hostByName(host, resolvedIp) != 1)) {
    log_e("could not get host from dns: %d", errno);
    return 0;
  }
  return beginPacket(resolvedIp, port);
}

int NetworkUDP::endPacket() {
  if (UNLIKELY(udp_server < 0 || tx_buffer == nullptr)) {
    return 0;
  }

  if (LIKELY(remote_ip.type() == IPv4)) {
    struct sockaddr_in recipient = {};
    recipient.sin_addr.s_addr = static_cast<uint32_t>(remote_ip);
    recipient.sin_family = AF_INET;
    recipient.sin_port = htons(remote_port);
    const int sent =
        sendto(udp_server, tx_buffer, tx_buffer_len, 0, reinterpret_cast<struct sockaddr*>(&recipient), sizeof(recipient));
    if (UNLIKELY(sent < 0)) {
      log_e("could not send data: %d", errno);
      return 0;
    }
#if LWIP_IPV6
  } else {
    ip_addr_t addr;
    remote_ip.to_ip_addr_t(&addr);
    struct sockaddr_in6 recipient = {};
    recipient.sin6_flowinfo = 0;
    inet6_addr_from_ip6addr(&recipient.sin6_addr, ip_2_ip6(&addr));
    recipient.sin6_family = AF_INET6;
    recipient.sin6_port = htons(remote_port);
    recipient.sin6_scope_id = remote_ip.zone();
    const int sent =
        sendto(udp_server, tx_buffer, tx_buffer_len, 0, reinterpret_cast<struct sockaddr*>(&recipient), sizeof(recipient));
    if (UNLIKELY(sent < 0)) {
      log_e("could not send data: %d", errno);
      return 0;
    }
#endif
  }
  return 1;
}

NETWORKCORE_S3_IRAM size_t NetworkUDP::write(uint8_t data) {
  if (UNLIKELY(tx_buffer == nullptr)) {
    return 0U;
  }
  if (UNLIKELY(tx_buffer_len >= kUdpMaxPacketSize)) {
    endPacket();
    tx_buffer_len = 0U;
  }
  tx_buffer[tx_buffer_len++] = static_cast<char>(data);
  return 1U;
}

NETWORKCORE_S3_IRAM size_t NetworkUDP::write(const uint8_t* buffer, size_t size) {
  if (UNLIKELY(tx_buffer == nullptr || buffer == nullptr || size == 0U)) {
    return 0U;
  }
  size_t total = 0U;
  while (total < size) {
    if (UNLIKELY(tx_buffer_len >= kUdpMaxPacketSize)) {
      endPacket();
      tx_buffer_len = 0U;
    }
    const size_t space = kUdpMaxPacketSize - tx_buffer_len;
    const size_t chunk = network_asm::asm_min(space, size - total);
    network_asm::fastCopySmallOrAligned(reinterpret_cast<uint8_t*>(tx_buffer) + tx_buffer_len, buffer + total, chunk);
    tx_buffer_len += chunk;
    total += chunk;
  }
  return total;
}

void NetworkUDP::flush() {
  clear();
}

NETWORKCORE_S3_IRAM int NetworkUDP::parsePacket() {
  if (UNLIKELY(udp_server < 0 || rx_buffer_pos < rx_buffer_len)) {
    return 0;
  }
  // Allocate flat RX buffer once and reuse across all packets (zero per-packet malloc/free/cbuf)
  if (UNLIKELY(!rx_buffer)) {
    rx_buffer = static_cast<uint8_t*>(malloc(kUdpMaxPacketSize));
    if (UNLIKELY(!rx_buffer)) {
      return 0;
    }
  }

  struct sockaddr_storage si_other_storage;
  socklen_t slen = sizeof(sockaddr_storage);
  // Single non-blocking recvfrom eliminates redundant ioctl(FIONREAD) syscall + double copy
  const int len = recvfrom(udp_server, rx_buffer, kUdpMaxPacketSize, MSG_DONTWAIT,
                           reinterpret_cast<struct sockaddr*>(&si_other_storage), &slen);
  if (len < 0) {
    if (LIKELY(errno == EWOULDBLOCK || errno == EAGAIN)) {
      return 0;
    }
    log_e("could not receive data: %d", errno);
    return 0;
  }

  if (LIKELY(si_other_storage.ss_family == AF_INET)) {
    const struct sockaddr_in& si_other = reinterpret_cast<const struct sockaddr_in&>(si_other_storage);
    remote_ip = IPAddress(si_other.sin_addr.s_addr);
    remote_port = ntohs(si_other.sin_port);
  }
#if LWIP_IPV6
  else if (si_other_storage.ss_family == AF_INET6) {
    const struct sockaddr_in6& si_other = reinterpret_cast<const struct sockaddr_in6&>(si_other_storage);
    remote_ip = IPAddress(IPv6, reinterpret_cast<const uint8_t*>(&si_other.sin6_addr), si_other.sin6_scope_id);
    ip_addr_t addr;
    remote_ip.to_ip_addr_t(&addr);
    /* Dual-stack: Unmap IPv4 mapped IPv6 addresses */
    if (remote_ip.type() == IPv6 && ip6_addr_isipv4mappedipv6(ip_2_ip6(&addr))) {
      unmap_ipv4_mapped_ipv6(ip_2_ip4(&addr), ip_2_ip6(&addr));
      IP_SET_TYPE_VAL(addr, IPADDR_TYPE_V4);
      remote_ip.from_ip_addr_t(&addr);
    }
    remote_port = ntohs(si_other.sin6_port);
  } else {
    remote_ip = ip_addr_any.u_addr.ip4.addr;
    remote_port = 0;
  }
#else
  else {
    remote_ip = ip_addr_any.addr;
    remote_port = 0;
  }
#endif // LWIP_IPV6=1

  rx_buffer_pos = 0U;
  rx_buffer_len = static_cast<uint16_t>(len);
  return len;
}

NETWORKCORE_S3_IRAM int NetworkUDP::available() {
  return static_cast<int>(rx_buffer_len - rx_buffer_pos);
}

NETWORKCORE_S3_IRAM int NetworkUDP::read() {
  if (UNLIKELY(rx_buffer_pos >= rx_buffer_len || !rx_buffer)) {
    return -1;
  }
  return rx_buffer[rx_buffer_pos++];
}

int NetworkUDP::read(unsigned char* buffer, size_t len) {
  return read(reinterpret_cast<char*>(buffer), len);
}

NETWORKCORE_S3_IRAM int NetworkUDP::read(char* buffer, size_t len) {
  const size_t avail = static_cast<size_t>(rx_buffer_len - rx_buffer_pos);
  if (UNLIKELY(avail == 0U || !rx_buffer || !buffer || len == 0U)) {
    return 0;
  }
  const size_t toRead = network_asm::asm_min(avail, len);
  network_asm::fastCopySmallOrAligned(reinterpret_cast<uint8_t*>(buffer), rx_buffer + rx_buffer_pos, toRead);
  rx_buffer_pos = static_cast<uint16_t>(rx_buffer_pos + toRead);
  return static_cast<int>(toRead);
}

NETWORKCORE_S3_IRAM int NetworkUDP::peek() {
  if (UNLIKELY(rx_buffer_pos >= rx_buffer_len || !rx_buffer)) {
    return -1;
  }
  return rx_buffer[rx_buffer_pos];
}

void NetworkUDP::clear() {
  rx_buffer_pos = 0U;
  rx_buffer_len = 0U;
}

IPAddress NetworkUDP::remoteIP() {
  return remote_ip;
}

uint16_t NetworkUDP::remotePort() {
  return remote_port;
}
