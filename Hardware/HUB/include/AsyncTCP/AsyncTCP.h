/*
  Asynchronous TCP library for Espressif MCUs

  Copyright (c) 2016 Hristo Gochkov. All rights reserved.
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
*/

#ifndef ASYNCTCP_H_
#define ASYNCTCP_H_

#include "IPAddress.h"
#if defined(__has_include)
#if __has_include("esp_arduino_version.h")
#include "esp_arduino_version.h"
#endif
#endif
#if !defined(ESP_ARDUINO_VERSION_MAJOR) || (ESP_ARDUINO_VERSION_MAJOR < 3)
#include "IPv6Address.h"
#define ASYNCTCP_HAS_IPV6_ADDRESS 1
#else
#define ASYNCTCP_HAS_IPV6_ADDRESS 0
#endif
// <functional> removed: all callbacks use zero-heap FastFunction SBO
#include "lwip/ip_addr.h"
#include "lwip/ip6_addr.h"

#include <ProjectConfig.h>

#ifndef LIBRETINY
#include "sdkconfig.h"
extern "C" {
#include "freertos/semphr.h"
#include "lwip/pbuf.h"
#include "lwip/tcp.h"
}
#else
extern "C" {
#include <semphr.h>
#include <lwip/pbuf.h>
}
#define CONFIG_ASYNC_TCP_RUNNING_CORE ACHAEMENID_ASYNC_TCP_CORE
#define CONFIG_ASYNC_TCP_USE_WDT 0
#endif

// Pin AsyncTCP to Core 0 (PRO_CPU, alongside Wi-Fi/LwIP) so Core 1 (APP_CPU) runs loop() unimpeded.
#ifndef CONFIG_ASYNC_TCP_RUNNING_CORE
#define CONFIG_ASYNC_TCP_RUNNING_CORE ACHAEMENID_ASYNC_TCP_CORE
#define CONFIG_ASYNC_TCP_USE_WDT 1 // if enabled, adds between 33us and 200us per event
#endif

#ifndef CONFIG_ASYNC_TCP_STACK_SIZE
#define CONFIG_ASYNC_TCP_STACK_SIZE ACHAEMENID_ASYNC_TCP_STACK_SIZE
#endif

class AsyncClient;

#define ASYNC_MAX_ACK_TIME 5000
#define ASYNC_WRITE_FLAG_COPY                                                                                          \
  0x01 // will allocate new buffer to hold the data while sending (else will hold reference to the data given)
#define ASYNC_WRITE_FLAG_MORE                                                                                          \
  0x02 // will not send PSH flag, meaning that there should be more data to be sent before the application should react.

#include <Optimization/FastFunction.h>
#include <Optimization/CompilerTraits.h>

// Max-Velocity Power-of-2 SBO callbacks (configured via ACHAEMENID_CALLBACK_SBO_BYTES)
typedef uniuno::FastFunction<void(void*, AsyncClient*), ACHAEMENID_CALLBACK_SBO_BYTES> AcConnectHandler;
typedef uniuno::FastFunction<void(void*, AsyncClient*, size_t len, uint32_t time), ACHAEMENID_CALLBACK_SBO_BYTES>
    AcAckHandler;
typedef uniuno::FastFunction<void(void*, AsyncClient*, int8_t error), ACHAEMENID_CALLBACK_SBO_BYTES> AcErrorHandler;
typedef uniuno::FastFunction<void(void*, AsyncClient*, void* data, size_t len), ACHAEMENID_CALLBACK_SBO_BYTES>
    AcDataHandler;
typedef uniuno::FastFunction<void(void*, AsyncClient*, struct pbuf* pb), ACHAEMENID_CALLBACK_SBO_BYTES> AcPacketHandler;
typedef uniuno::FastFunction<void(void*, AsyncClient*, uint32_t time), ACHAEMENID_CALLBACK_SBO_BYTES> AcTimeoutHandler;

struct tcp_pcb;
struct ip_addr;

class AsyncClient {
public:
  AsyncClient(tcp_pcb* pcb = 0);
  ~AsyncClient();

  AsyncClient& operator=(const AsyncClient& other);
  AsyncClient& operator+=(const AsyncClient& other);

  bool operator==(const AsyncClient& other);

  bool operator!=(const AsyncClient& other) { return !(*this == other); }
  bool connect(IPAddress ip, uint16_t port);
#if ASYNCTCP_HAS_IPV6_ADDRESS
  bool connect(IPv6Address ip, uint16_t port);
#endif
  bool connect(const char* host, uint16_t port);
  void close(bool now = false);
  FORCE_INLINE void stop() { close(false); }
  int8_t abort();
  FORCE_INLINE bool free() { return freeable(); }

  FORCE_INLINE bool canSend() { return space() > 0; } // ack is not pending
  FORCE_INLINE size_t space() {                       // space available in the TCP window
    tcp_pcb* const p = _pcb;
    if (LIKELY((p != nullptr) && (p->state == 4))) {
      return tcp_sndbuf(p);
    }
    return 0;
  }
  size_t add(const char* data, size_t size, uint8_t apiflags = ASYNC_WRITE_FLAG_COPY); // add for sending
  bool send(); // send all data added with the method above

  // write equals add()+send()
  size_t write(const char* data);
  size_t write(const char* data, size_t size, uint8_t apiflags = ASYNC_WRITE_FLAG_COPY); // only when canSend() == true

  FORCE_INLINE uint8_t state() {
    tcp_pcb* const p = _pcb;
    return p ? p->state : 0U;
  }
  FORCE_INLINE bool connecting() {
    tcp_pcb* const p = _pcb;
    return p != nullptr && (static_cast<uint8_t>(p->state - 1U) < 3U);
  }
  FORCE_INLINE bool connected() {
    tcp_pcb* const p = _pcb;
    return LIKELY(p != nullptr) && (p->state == 4);
  }
  FORCE_INLINE bool disconnecting() {
    tcp_pcb* const p = _pcb;
    return p != nullptr && (static_cast<uint8_t>(p->state - 5U) < 5U);
  }
  FORCE_INLINE bool disconnected() {
    tcp_pcb* const p = _pcb;
    return (p == nullptr) || (p->state == 0 || p->state == 10);
  }
  FORCE_INLINE bool freeable() {
    tcp_pcb* const p = _pcb;
    return (!p) || (p->state == 0 || p->state > 4);
  } // disconnected or disconnecting
  FORCE_INLINE bool hasPollInterest() const {
    if (static_cast<bool>(_poll_cb) || _rx_timeout != 0) return true;
    if (_ack_timeout != 0) {
      const uint32_t one_day = 86400000U;
      if ((_rx_last_ack - _tx_last_packet + one_day) < one_day) return true;
    }
    return false;
  }

  FORCE_INLINE uint16_t getMss() {
    tcp_pcb* const p = _pcb;
    return p ? tcp_mss(p) : 0U;
  }

  FORCE_INLINE uint32_t getRxTimeout() { return _rx_timeout; }
  FORCE_INLINE void setRxTimeout(uint32_t timeout) { _rx_timeout = timeout; } // no RX data timeout in seconds

  FORCE_INLINE uint32_t getAckTimeout() { return _ack_timeout; }
  FORCE_INLINE void setAckTimeout(uint32_t timeout) { _ack_timeout = timeout; } // no ACK timeout in milliseconds

  void setNoDelay(bool nodelay);
  FORCE_INLINE bool getNoDelay() {
    tcp_pcb* const p = _pcb;
    return (p != nullptr) && tcp_nagle_disabled(p);
  }

  FORCE_INLINE uint32_t getRemoteAddress() {
    tcp_pcb* const p = _pcb;
    if (UNLIKELY(!p)) return 0U;
#if LWIP_IPV4 && LWIP_IPV6
    return p->remote_ip.u_addr.ip4.addr;
#else
    return p->remote_ip.addr;
#endif
  }
  FORCE_INLINE uint16_t getRemotePort() {
    tcp_pcb* const p = _pcb;
    return LIKELY(p != nullptr) ? p->remote_port : 0U;
  }
  FORCE_INLINE uint32_t getLocalAddress() {
    tcp_pcb* const p = _pcb;
    if (UNLIKELY(!p)) return 0U;
#if LWIP_IPV4 && LWIP_IPV6
    return p->local_ip.u_addr.ip4.addr;
#else
    return p->local_ip.addr;
#endif
  }
  FORCE_INLINE uint16_t getLocalPort() {
    tcp_pcb* const p = _pcb;
    return LIKELY(p != nullptr) ? p->local_port : 0U;
  }
#if LWIP_IPV6
  ip6_addr_t getRemoteAddress6();
  ip6_addr_t getLocalAddress6();
#if ASYNCTCP_HAS_IPV6_ADDRESS
  IPv6Address remoteIP6();
  IPv6Address localIP6();
#endif
#endif

  // compatibility
  IPAddress remoteIP();
  FORCE_INLINE uint16_t remotePort() { return getRemotePort(); }
  IPAddress localIP();
  FORCE_INLINE uint16_t localPort() { return getLocalPort(); }

  void onConnect(AcConnectHandler cb, void* arg = 0);    // on successful connect
  void onDisconnect(AcConnectHandler cb, void* arg = 0); // disconnected
  void onAck(AcAckHandler cb, void* arg = 0);            // ack received
  void onError(AcErrorHandler cb, void* arg = 0);        // unsuccessful connect or error
  void onData(AcDataHandler cb, void* arg = 0);          // data received (called if onPacket is not used)
  void onPacket(AcPacketHandler cb, void* arg = 0);      // data received
  void onTimeout(AcTimeoutHandler cb, void* arg = 0);    // ack timeout
  void onPoll(AcConnectHandler cb, void* arg = 0);       // every 125ms when connected

  void ackPacket(struct pbuf* pb);      // ack pbuf from onPacket
  size_t ack(size_t len);               // ack data that you have not acked using the method below
  void ackLater() { _ack_pcb = false; } // will not ack the current packet. Call from onData

  const char* errorToString(int8_t error);
  const char* stateToString();

  // Do not use any of the functions below!
  static int8_t _s_poll(void* arg, struct tcp_pcb* tpcb);
  static int8_t _s_recv(void* arg, struct tcp_pcb* tpcb, struct pbuf* pb, int8_t err);
  static int8_t _s_fin(void* arg, struct tcp_pcb* tpcb, int8_t err);
  static int8_t _s_lwip_fin(void* arg, struct tcp_pcb* tpcb, int8_t err);
  static void _s_lwip_error(void* arg);
  static void _s_error(void* arg, int8_t err);
  static int8_t _s_sent(void* arg, struct tcp_pcb* tpcb, uint16_t len);
  static int8_t _s_connected(void* arg, void* tpcb, int8_t err);
  static void _s_dns_found(const char* name, struct ip_addr* ipaddr, void* arg);

  int8_t _recv(tcp_pcb* pcb, pbuf* pb, int8_t err);
  FORCE_INLINE tcp_pcb* pcb() { return _pcb; }

protected:
  bool _connect(ip_addr_t addr, uint16_t port);

  // Cache-line packed hot scalar fields (first 32B cache line)
  tcp_pcb* _pcb;
  int8_t _closed_slot;
  bool _ack_pcb;
  uint16_t _connect_port;
  uint32_t _tx_last_packet;
  uint32_t _rx_ack_len;
  uint32_t _rx_last_packet;
  uint32_t _rx_timeout;
  uint32_t _rx_last_ack;
  uint32_t _ack_timeout;

  // Hot-path callbacks clustered immediately after hot scalars
  AcDataHandler _recv_cb;
  void* _recv_cb_arg;
  AcAckHandler _sent_cb;
  void* _sent_cb_arg;
  AcConnectHandler _poll_cb;
  void* _poll_cb_arg;

  // Lifecycle / cold callbacks
  AcPacketHandler _pb_cb;
  void* _pb_cb_arg;
  AcConnectHandler _connect_cb;
  void* _connect_cb_arg;
  AcConnectHandler _discard_cb;
  void* _discard_cb_arg;
  AcErrorHandler _error_cb;
  void* _error_cb_arg;
  AcTimeoutHandler _timeout_cb;
  void* _timeout_cb_arg;

  int8_t _close();
  void _free_closed_slot();
  void _allocate_closed_slot();
  int8_t _connected(void* pcb, int8_t err);
  void _lwip_error();
  void _error(int8_t err);
  int8_t _poll(tcp_pcb* pcb);
  int8_t _sent(tcp_pcb* pcb, uint16_t len);
  int8_t _fin(tcp_pcb* pcb, int8_t err);
  int8_t _lwip_fin(tcp_pcb* pcb, int8_t err);
  void _dns_found(struct ip_addr* ipaddr);

public:
  AsyncClient* prev;
  AsyncClient* next;
};

class AsyncServer {
public:
  AsyncServer(IPAddress addr, uint16_t port);
#if ASYNCTCP_HAS_IPV6_ADDRESS
  AsyncServer(IPv6Address addr, uint16_t port);
#endif
  AsyncServer(uint16_t port);
  ~AsyncServer();
  void onClient(AcConnectHandler cb, void* arg);
  void begin();
  void end();
  FORCE_INLINE void setNoDelay(bool nodelay) { _noDelay = nodelay; }
  FORCE_INLINE bool getNoDelay() { return _noDelay; }
  FORCE_INLINE uint8_t status() {
    tcp_pcb* const p = _pcb;
    return p ? p->state : 0U;
  }

  // Do not use any of the functions below!
  static int8_t _s_accept(void* arg, tcp_pcb* newpcb, int8_t err);
  static int8_t _s_accepted(void* arg, AsyncClient* client);

protected:
  uint16_t _port;
  bool _bind4 = false;
  bool _bind6 = false;
  IPAddress _addr;
#if ASYNCTCP_HAS_IPV6_ADDRESS
  IPv6Address _addr6;
#endif
  bool _noDelay;
  tcp_pcb* _pcb;
  AcConnectHandler _connect_cb;
  void* _connect_cb_arg;

  int8_t _accept(tcp_pcb* newpcb, int8_t err);
  int8_t _accepted(AsyncClient* client);
};

#endif /* ASYNCTCP_H_ */
