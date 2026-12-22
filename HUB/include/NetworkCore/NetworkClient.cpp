/*
  Client.h - Client class for Raspberry Pi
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

#include "NetworkClient.h"
#include "NetworkManager.h"
#include "NetworkAsm.h"
#include <atomic>
#include <lwip/sockets.h>
#include <lwip/netdb.h>
#include <errno.h>
#include <esp_heap_caps.h>
#include <Optimization/PsramAlloc.h>
#include <freertos/FreeRTOS.h>
#include <freertos/portmacro.h>

#ifndef IN6_IS_ADDR_V4MAPPED
#define IN6_IS_ADDR_V4MAPPED(a)                                                                                        \
  ((((__const uint32_t*)(a))[0] == 0) && (((__const uint32_t*)(a))[1] == 0) &&                                         \
   (((__const uint32_t*)(a))[2] == htonl(0xffff)))
#endif

#define WIFI_CLIENT_DEF_CONN_TIMEOUT_MS (3000)
#define WIFI_CLIENT_MAX_WRITE_RETRY (10)
#define WIFI_CLIENT_SELECT_TIMEOUT_US (1000000)
#define WIFI_CLIENT_FLUSH_BUFFER_SIZE (1024)

#undef connect
#undef write
#undef read

// Memory-for-Speed: Prefer external Octal PSRAM (fallback to internal DRAM on non-PSRAM targets)
// for the 6 x 2872B = ~17.2 KB RX pool while keeping pool metadata/locks in internal DRAM.
static constexpr size_t kRxPoolSlots = 6U;
static constexpr size_t kRxPoolSlotSize = 2872U;
static constexpr size_t kRxPoolTotalBytes = kRxPoolSlots * kRxPoolSlotSize;
// Exact fixed-point reciprocal for division-free slot index: (offset * 5842U) >> 24 == offset / 2872
static constexpr uint32_t kRxPoolRecipMul = 5842U;
static constexpr uint32_t kRxPoolRecipShift = 24U;
static_assert(((0U * kRxPoolSlotSize) * kRxPoolRecipMul) >> kRxPoolRecipShift == 0U, "RX pool recip slot 0");
static_assert(((1U * kRxPoolSlotSize) * kRxPoolRecipMul) >> kRxPoolRecipShift == 1U, "RX pool recip slot 1");
static_assert(((2U * kRxPoolSlotSize) * kRxPoolRecipMul) >> kRxPoolRecipShift == 2U, "RX pool recip slot 2");
static_assert(((3U * kRxPoolSlotSize) * kRxPoolRecipMul) >> kRxPoolRecipShift == 3U, "RX pool recip slot 3");
static_assert(((4U * kRxPoolSlotSize) * kRxPoolRecipMul) >> kRxPoolRecipShift == 4U, "RX pool recip slot 4");
static_assert(((5U * kRxPoolSlotSize) * kRxPoolRecipMul) >> kRxPoolRecipShift == 5U, "RX pool recip slot 5");

static std::atomic<uint8_t*> s_rxPoolBase{nullptr};
static uint32_t s_rxPoolFreeMask = (1UL << kRxPoolSlots) - 1U;
static portMUX_TYPE s_rxPoolMux = portMUX_INITIALIZER_UNLOCKED;

static uint8_t* ensureRxPoolBase() {
  uint8_t* base = s_rxPoolBase.load(std::memory_order_acquire);
  if (LIKELY(base != nullptr)) {
    return base;
  }
  // Allocate outside spinlock (heap_caps_malloc takes FreeRTOS heap mutex)
  uint8_t* candidate = static_cast<uint8_t*>(uniuno::psramPreferMalloc(kRxPoolTotalBytes));
  if (UNLIKELY(candidate == nullptr)) {
    return nullptr;
  }
  uint8_t* expected = nullptr;
  if (!s_rxPoolBase.compare_exchange_strong(expected, candidate, std::memory_order_release,
                                            std::memory_order_acquire)) {
    uniuno::psramFree(candidate);
    return expected;
  }
  return candidate;
}

static uint8_t* allocRxBuffer(size_t size) {
  if (LIKELY(size <= kRxPoolSlotSize)) {
    uint8_t* base = ensureRxPoolBase();
    if (LIKELY(base != nullptr)) {
      portENTER_CRITICAL(&s_rxPoolMux);
      const uint32_t mask = s_rxPoolFreeMask;
      if (LIKELY(mask != 0U)) {
        const uint32_t idx = network_asm::asm_ctz32(mask);
        s_rxPoolFreeMask = mask & ~(1UL << idx);
        portEXIT_CRITICAL(&s_rxPoolMux);
        return base + (static_cast<size_t>(idx) * kRxPoolSlotSize);
      }
      portEXIT_CRITICAL(&s_rxPoolMux);
    }
  }
  return static_cast<uint8_t*>(malloc(size));
}

static void releaseRxBuffer(uint8_t* ptr) {
  if (UNLIKELY(!ptr)) {
    return;
  }
  uint8_t* basePtr = s_rxPoolBase.load(std::memory_order_acquire);
  if (LIKELY(basePtr != nullptr)) {
    const uintptr_t base = reinterpret_cast<uintptr_t>(basePtr);
    const uintptr_t p = reinterpret_cast<uintptr_t>(ptr);
    if (LIKELY(network_asm::asm_in_range(p, base, kRxPoolTotalBytes))) {
      const uint32_t offset = static_cast<uint32_t>(p - base);
      const uint32_t idx = (offset * kRxPoolRecipMul) >> kRxPoolRecipShift;
      portENTER_CRITICAL(&s_rxPoolMux);
      s_rxPoolFreeMask |= (1UL << idx);
      portEXIT_CRITICAL(&s_rxPoolMux);
      return;
    }
  }
  free(ptr);
}

class NetworkClientRxBuffer {
private:
  size_t _size;
  uint8_t* _buffer;
  size_t _pos;
  size_t _fill;
  int _fd;
  bool _failed;

  size_t r_available() {
    if (UNLIKELY(_fd < 0)) {
      return 0U;
    }
    int count = -1;
#ifdef ESP_IDF_VERSION_MAJOR
    int res = lwip_ioctl(_fd, FIONREAD, &count);
#else
    int res = lwip_ioctl_r(_fd, FIONREAD, &count);
#endif
    if (UNLIKELY(res < 0 || count < 0)) {
      _failed = true;
      return 0U;
    }
    return static_cast<size_t>(count);
  }

  size_t fillBuffer() {
    if (UNLIKELY(_fd < 0)) {
      _failed = true;
      return 0U;
    }
    if (UNLIKELY(!_buffer)) {
      _buffer = allocRxBuffer(_size);
      if (UNLIKELY(!_buffer)) {
        log_e("Not enough memory to allocate buffer");
        _failed = true;
        return 0U;
      }
    }
    if (_pos == _fill) {
      _fill = 0U;
      _pos = 0U;
    }
    if (UNLIKELY(_size <= _fill)) {
      return 0U;
    }
    const int res = recv(_fd, _buffer + _fill, _size - _fill, MSG_DONTWAIT);
    if (res < 0) {
      if (UNLIKELY(errno != EWOULDBLOCK && errno != EAGAIN)) {
        _failed = true;
      }
      return 0U;
    }
    _fill += static_cast<size_t>(res);
    return static_cast<size_t>(res);
  }

public:
  NetworkClientRxBuffer(int fd, size_t size = kRxPoolSlotSize)
      : _size(size), _buffer(nullptr), _pos(0U), _fill(0U), _fd(fd), _failed(false) {}

  ~NetworkClientRxBuffer() { releaseRxBuffer(_buffer); }

  FORCE_INLINE bool failed() const { return _failed; }
  FORCE_INLINE bool hasBuffered() const { return _pos < _fill; }
  FORCE_INLINE int readBufferedByte() { return _buffer[_pos++]; }

  FORCE_INLINE int readByte() {
    if (LIKELY(_pos < _fill)) {
      return _buffer[_pos++];
    }
    if (!fillBuffer()) {
      return -1;
    }
    return _buffer[_pos++];
  }

  int read(uint8_t* dst, size_t len) {
    if (UNLIKELY(!dst || !len)) {
      return _failed ? -1 : 0;
    }
    size_t a = _fill - _pos;
    if (LIKELY(a >= len)) {
      network_asm::fastCopySmallOrAligned(dst, _buffer + _pos, len);
      _pos += len;
      return static_cast<int>(len);
    }
    if (a == 0U && !fillBuffer()) {
      return _failed ? -1 : 0;
    }
    a = _fill - _pos;
    if (LIKELY(len <= a || ((len - a) <= (_size - _fill) && fillBuffer() >= (len - a)))) {
      network_asm::fastCopySmallOrAligned(dst, _buffer + _pos, len);
      _pos += len;
      return static_cast<int>(len);
    }
    size_t left = len;
    size_t toRead = a;
    uint8_t* buf = dst;
    network_asm::fastCopySmallOrAligned(buf, _buffer + _pos, toRead);
    _pos += toRead;
    left -= toRead;
    buf += toRead;
    while (left != 0U) {
      if (!fillBuffer()) {
        return static_cast<int>(len - left);
      }
      a = _fill - _pos;
      toRead = network_asm::asm_min(a, left);
      network_asm::fastCopySmallOrAligned(buf, _buffer + _pos, toRead);
      _pos += toRead;
      left -= toRead;
      buf += toRead;
    }
    return static_cast<int>(len);
  }

  FORCE_INLINE int peek() {
    if (UNLIKELY(_pos == _fill) && !fillBuffer()) {
      return -1;
    }
    return _buffer[_pos];
  }

  FORCE_INLINE size_t available() {
    const size_t buffered = _fill - _pos;
    if (LIKELY(buffered > 0U)) {
      return buffered;
    }
    return r_available();
  }

  void clear() {
    if (r_available() > 0U) {
      _pos = _fill;
      while (fillBuffer() > 0U) {
        _pos = _fill;
      }
    }
    _pos = 0U;
    _fill = 0U;
  }
};

class NetworkClientSocketHandle {
private:
  int sockfd;

public:
  explicit NetworkClientSocketHandle(int fd) : sockfd(fd) {}

  ~NetworkClientSocketHandle() { close(); }

  void close() {
    if (sockfd >= 0) {
      ::close(sockfd);
      sockfd = -1;
    }
  }

  FORCE_INLINE int fd() const { return sockfd; }
};

NetworkClient::NetworkClient()
    : clientSocketHandle(nullptr), _rxBuffer(nullptr), _connected(false), _sse(false),
      _timeout(WIFI_CLIENT_DEF_CONN_TIMEOUT_MS), _lastWriteTimeout(0), _lastReadTimeout(0), next(NULL) {}

NetworkClient::NetworkClient(int fd)
    : clientSocketHandle(std::make_shared<NetworkClientSocketHandle>(fd)),
      _rxBuffer(std::make_shared<NetworkClientRxBuffer>(fd)), _connected(true), _sse(false),
      _timeout(WIFI_CLIENT_DEF_CONN_TIMEOUT_MS), _lastWriteTimeout(0), _lastReadTimeout(0), next(NULL) {}

NetworkClient::~NetworkClient() {}

void NetworkClient::stop() {
  if (clientSocketHandle) {
    clientSocketHandle->close();
  }
  clientSocketHandle = nullptr;
  _rxBuffer = nullptr;
  _connected = false;
  _lastReadTimeout = 0;
  _lastWriteTimeout = 0;
}

int NetworkClient::connect(IPAddress ip, uint16_t port) {
  return connect(ip, port, _timeout);
}

int NetworkClient::connect(IPAddress ip, uint16_t port, int32_t timeout_ms) {
  struct sockaddr_storage serveraddr = {};
  _timeout = timeout_ms;
  int sockfd = -1;

#if CONFIG_LWIP_IPV6
  if (ip.type() == IPv6) {
    struct sockaddr_in6* tmpaddr = reinterpret_cast<struct sockaddr_in6*>(&serveraddr);
    sockfd = socket(AF_INET6, SOCK_STREAM, 0);
    tmpaddr->sin6_family = AF_INET6;
    memcpy(tmpaddr->sin6_addr.un.u8_addr, &ip[0], 16);
    tmpaddr->sin6_port = htons(port);
    tmpaddr->sin6_scope_id = ip.zone();
  } else {
#endif
    struct sockaddr_in* tmpaddr = reinterpret_cast<struct sockaddr_in*>(&serveraddr);
    sockfd = socket(AF_INET, SOCK_STREAM, 0);
    tmpaddr->sin_family = AF_INET;
    tmpaddr->sin_addr.s_addr = ip;
    tmpaddr->sin_port = htons(port);
#if CONFIG_LWIP_IPV6
  }
#endif
  if (UNLIKELY(sockfd < 0)) {
    log_e("socket: %d", errno);
    return 0;
  }
  fcntl(sockfd, F_SETFL, fcntl(sockfd, F_GETFL, 0) | O_NONBLOCK);

  fd_set fdset;
  struct timeval tv = {};
  FD_ZERO(&fdset);
  FD_SET(sockfd, &fdset);
  if (_timeout >= 0) {
    network_asm::timeoutMsToTimeval(static_cast<uint32_t>(_timeout), tv);
  }

#ifdef ESP_IDF_VERSION_MAJOR
  int res = lwip_connect(sockfd, reinterpret_cast<struct sockaddr*>(&serveraddr), sizeof(serveraddr));
#else
  int res = lwip_connect_r(sockfd, reinterpret_cast<struct sockaddr*>(&serveraddr), sizeof(serveraddr));
#endif
  if (res < 0 && errno != EINPROGRESS) {
    log_e("connect on fd %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
    close(sockfd);
    return 0;
  }

  res = select(sockfd + 1, nullptr, &fdset, nullptr, _timeout < 0 ? nullptr : &tv);
  if (res < 0) {
    log_e("select on fd %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
    close(sockfd);
    return 0;
  } else if (res == 0) {
    log_i("select returned due to timeout %d ms for fd %d", _timeout, sockfd);
    close(sockfd);
    return 0;
  } else {
    int sockerr = 0;
    socklen_t len = static_cast<socklen_t>(sizeof(int));
    res = getsockopt(sockfd, SOL_SOCKET, SO_ERROR, &sockerr, &len);

    if (res < 0) {
      log_e("getsockopt on fd %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
      close(sockfd);
      return 0;
    }

    if (sockerr != 0) {
      log_e("socket error on fd %d, errno: %d, \"%s\"", sockfd, sockerr, strerror(sockerr));
      close(sockfd);
      return 0;
    }
  }

#define ROE_WIFICLIENT(x, msg)                                                                                         \
  do {                                                                                                                 \
    if (UNLIKELY((x) < 0)) {                                                                                           \
      log_e("Setsockopt '" msg "' on fd %d failed. errno: %d, \"%s\"", sockfd, errno, strerror(errno));                \
      close(sockfd);                                                                                                   \
      return 0;                                                                                                        \
    }                                                                                                                  \
  } while (0)
  if (_timeout >= 0) {
    ROE_WIFICLIENT(setsockopt(sockfd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv)), "SO_SNDTIMEO");
    ROE_WIFICLIENT(setsockopt(sockfd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)), "SO_RCVTIMEO");
    _lastWriteTimeout = _timeout;
    _lastReadTimeout = _timeout;
  } else {
    _lastWriteTimeout = 0;
    _lastReadTimeout = 0;
  }
#undef ROE_WIFICLIENT

  fcntl(sockfd, F_SETFL, fcntl(sockfd, F_GETFL, 0) & (~O_NONBLOCK));
  clientSocketHandle = std::make_shared<NetworkClientSocketHandle>(sockfd);
  _rxBuffer = std::make_shared<NetworkClientRxBuffer>(sockfd);

  _connected = true;
  return 1;
}

int NetworkClient::connect(const char* host, uint16_t port) {
  return connect(host, port, _timeout);
}

int NetworkClient::connect(const char* host, uint16_t port, int32_t timeout_ms) {
  IPAddress srv(static_cast<uint32_t>(0));
  if (Network.hostByName(host, srv) != 1) {
    return 0;
  }
  return connect(srv, port, timeout_ms);
}

int NetworkClient::setSocketOption(int option, char* value, size_t len) {
  return setSocketOption(SOL_SOCKET, option, static_cast<const void*>(value), len);
}

int NetworkClient::setSocketOption(int level, int option, const void* value, size_t len) {
  const int sockfd = fd();
  if (UNLIKELY(sockfd < 0)) {
    return -1;
  }
  const int res = setsockopt(sockfd, level, option, value, len);
  if (UNLIKELY(res < 0)) {
    log_e("fail on %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
  }
  return res;
}

int NetworkClient::getSocketOption(int level, int option, const void* value, size_t size) {
  const int sockfd = fd();
  if (UNLIKELY(sockfd < 0)) {
    return -1;
  }
  socklen_t optlen = static_cast<socklen_t>(size);
  const int res = getsockopt(sockfd, level, option, const_cast<void*>(value), &optlen);
  if (UNLIKELY(res < 0)) {
    log_e("fail on fd %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
  }
  return res;
}

int NetworkClient::setOption(int option, int* value) {
  return setSocketOption(IPPROTO_TCP, option, static_cast<const void*>(value), sizeof(int));
}

int NetworkClient::getOption(int option, int* value) {
  const int sockfd = fd();
  if (UNLIKELY(sockfd < 0)) {
    return -1;
  }
  socklen_t size = sizeof(int);
  const int res = getsockopt(sockfd, IPPROTO_TCP, option, reinterpret_cast<char*>(value), &size);
  if (UNLIKELY(res < 0)) {
    log_e("fail on fd %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
  }
  return res;
}

void NetworkClient::setConnectionTimeout(uint32_t milliseconds) {
  _timeout = static_cast<int>(milliseconds);
}

int NetworkClient::setNoDelay(bool nodelay) {
  int flag = nodelay ? 1 : 0;
  return setOption(TCP_NODELAY, &flag);
}

bool NetworkClient::getNoDelay() {
  int flag = 0;
  getOption(TCP_NODELAY, &flag);
  return flag != 0;
}

size_t NetworkClient::write(uint8_t data) {
  return write(&data, 1U);
}

NETWORKCORE_S3_IRAM int NetworkClient::read() {
  // Fast path: 1-byte cached read skips virtual fd(), setsockopt check, and memcpy dispatch
  if (LIKELY(_rxBuffer != nullptr && _lastReadTimeout == _timeout && _rxBuffer->hasBuffered())) {
    return _rxBuffer->readBufferedByte();
  }
  if (UNLIKELY(_lastReadTimeout != _timeout)) {
    const int sockfd = fd();
    if (sockfd >= 0 && _timeout >= 0) {
      struct timeval timeout_tv;
      network_asm::timeoutMsToTimeval(static_cast<uint32_t>(_timeout), timeout_tv);
      if (setsockopt(sockfd, SOL_SOCKET, SO_RCVTIMEO, &timeout_tv, sizeof(struct timeval)) >= 0) {
        _lastReadTimeout = _timeout;
      }
    }
  }
  if (UNLIKELY(!_rxBuffer)) {
    return -1;
  }
  const int byteVal = _rxBuffer->readByte();
  if (UNLIKELY(_rxBuffer->failed())) {
    log_e("fail on fd %d, errno: %d, \"%s\"", fd(), errno, strerror(errno));
    stop();
    return -1;
  }
  return byteVal;
}

void NetworkClient::flush() {
  // NetworkClient has no TX buffer; clear() is the explicit RX discard API.
}

NETWORKCORE_S3_IRAM size_t NetworkClient::write(const uint8_t* buf, size_t size) {
  const int socketFileDescriptor = fd();
  if (UNLIKELY(!_connected || (socketFileDescriptor < 0) || !buf || size == 0U)) {
    return 0U;
  }

  if (UNLIKELY(_lastWriteTimeout != _timeout && _timeout >= 0)) {
    struct timeval timeout_tv;
    network_asm::timeoutMsToTimeval(static_cast<uint32_t>(_timeout), timeout_tv);
    if (setsockopt(socketFileDescriptor, SOL_SOCKET, SO_SNDTIMEO, &timeout_tv, sizeof(struct timeval)) >= 0) {
      _lastWriteTimeout = _timeout;
    }
  }

  int retry = WIFI_CLIENT_MAX_WRITE_RETRY;
  size_t totalBytesSent = 0U;
  size_t bytesRemaining = size;

  while (retry > 0) {
    // Hot-Path: optimistic non-blocking send skips select() VFS/LwIP overhead on 99% of frames
    const int res = send(socketFileDescriptor, buf, bytesRemaining, MSG_DONTWAIT);
    if (LIKELY(res > 0)) {
      totalBytesSent += static_cast<size_t>(res);
      if (LIKELY(totalBytesSent >= size)) {
        return totalBytesSent;
      }
      buf += res;
      bytesRemaining -= static_cast<size_t>(res);
      retry = WIFI_CLIENT_MAX_WRITE_RETRY;
      continue;
    }

    if (res < 0 && errno != EAGAIN && errno != EWOULDBLOCK) {
      log_e("fail on fd %d, errno: %d, \"%s\"", socketFileDescriptor, errno, strerror(errno));
      stop();
      return totalBytesSent;
    }

    // TX buffer temporarily full -> wait for writability via select()
    --retry;
    fd_set set;
    struct timeval tv;
    FD_ZERO(&set);
    FD_SET(socketFileDescriptor, &set);
    tv.tv_sec = 0;
    tv.tv_usec = WIFI_CLIENT_SELECT_TIMEOUT_US;

    if (select(socketFileDescriptor + 1, nullptr, &set, nullptr, &tv) < 0) {
      return totalBytesSent;
    }
  }
  return totalBytesSent;
}

size_t NetworkClient::write_P(PGM_P buf, size_t size) {
  return write(buf, size);
}

static size_t writeStreamPooled(NetworkClient& client, Stream& stream, size_t maxLen, bool bounded) {
  uint8_t* buf = allocRxBuffer(kRxPoolSlotSize);
  if (UNLIKELY(!buf)) {
    return 0U;
  }
  auto availNonNeg = [&stream]() -> size_t {
    const int avail = stream.available();
    return (avail > 0) ? static_cast<size_t>(avail) : 0U;
  };
  size_t written = 0U;
  size_t remaining = bounded ? maxLen : availNonNeg();
  while (remaining > 0U) {
    const size_t toRead = network_asm::asm_min(remaining, kRxPoolSlotSize);
    const size_t toWrite = stream.readBytes(buf, toRead);
    if (UNLIKELY(toWrite == 0U)) {
      break;
    }
    const size_t sent = client.write(buf, toWrite);
    written += sent;
    if (UNLIKELY(sent == 0U)) {
      break;
    }
    remaining = bounded ? (remaining - toWrite) : availNonNeg();
  }
  releaseRxBuffer(buf);
  return written;
}

size_t NetworkClient::write(Stream& stream) {
  return writeStreamPooled(*this, stream, 0U, false);
}

size_t NetworkClient::write(Stream& stream, size_t length) {
  return writeStreamPooled(*this, stream, length, true);
}

NETWORKCORE_S3_IRAM int NetworkClient::read(uint8_t* buf, size_t size) {
  if (UNLIKELY(_lastReadTimeout != _timeout && _timeout >= 0)) {
    const int sockfd = fd();
    if (sockfd >= 0) {
      struct timeval timeout_tv;
      network_asm::timeoutMsToTimeval(static_cast<uint32_t>(_timeout), timeout_tv);
      if (setsockopt(sockfd, SOL_SOCKET, SO_RCVTIMEO, &timeout_tv, sizeof(struct timeval)) >= 0) {
        _lastReadTimeout = _timeout;
      }
    }
  }

  int res = -1;
  if (LIKELY(_rxBuffer != nullptr)) {
    res = _rxBuffer->read(buf, size);
    if (UNLIKELY(_rxBuffer->failed())) {
      log_e("fail on fd %d, errno: %d, \"%s\"", fd(), errno, strerror(errno));
      stop();
    }
  }
  return res;
}

size_t NetworkClient::readBytes(char* buffer, size_t length) {
  size_t left = length;
  size_t sofar = 0U;
  const uint32_t timeoutMs = static_cast<uint32_t>(getTimeout());
  uint32_t startMs = network_asm::fast_millis();
  while (left != 0U) {
    const int r = read(reinterpret_cast<uint8_t*>(buffer) + sofar, left);
    if (UNLIKELY(r < 0)) {
      break;
    }
    if (LIKELY(r > 0)) {
      left -= static_cast<size_t>(r);
      sofar += static_cast<size_t>(r);
      startMs = network_asm::fast_millis();
    } else {
      if (static_cast<uint32_t>(network_asm::fast_millis() - startMs) >= timeoutMs) {
        log_w("Timeout waiting for data on fd %d", fd());
        break;
      }
      delay(2);
    }
  }
  return sofar;
}

NETWORKCORE_S3_IRAM int NetworkClient::peek() {
  const int sockfd = fd();
  if (UNLIKELY(sockfd < 0 || !_rxBuffer)) {
    return -1;
  }
  const int res = _rxBuffer->peek();
  if (UNLIKELY(_rxBuffer->failed())) {
    log_e("fail on fd %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
    stop();
  }
  return res;
}

NETWORKCORE_S3_IRAM int NetworkClient::available() {
  const int sockfd = fd();
  if (UNLIKELY(sockfd < 0 || !_rxBuffer)) {
    return 0;
  }
  const int res = static_cast<int>(_rxBuffer->available());
  if (UNLIKELY(_rxBuffer->failed())) {
    log_e("fail on fd %d, errno: %d, \"%s\"", sockfd, errno, strerror(errno));
    stop();
  }
  return res;
}

void NetworkClient::clear() {
  if (_rxBuffer != nullptr) {
    _rxBuffer->clear();
  }
}

NETWORKCORE_S3_IRAM uint8_t NetworkClient::connected() {
  const int sockfd = fd();
  if (UNLIKELY(sockfd == -1 && _connected)) {
    stop();
    return 0;
  }
  if (_connected) {
    uint8_t dummy;
    const int res = recv(sockfd, &dummy, 1U, MSG_DONTWAIT | MSG_PEEK);
    if (res < 0 && UNLIKELY(network_asm::isFatalSocketErrno(errno))) {
      _connected = false;
      log_d("Disconnected: RES: %d, ERR: %d", res, errno);
    } else {
      _connected = true;
    }
  }
  return _connected;
}

IPAddress NetworkClient::remoteIP(int fd) const {
  if (UNLIKELY(fd < 0)) {
    return IPAddress(0, 0, 0, 0);
  }
  struct sockaddr_storage addr = {};
  socklen_t len = sizeof(addr);
  if (UNLIKELY(getpeername(fd, reinterpret_cast<struct sockaddr*>(&addr), &len) < 0)) {
    return IPAddress(0, 0, 0, 0);
  }

  if (reinterpret_cast<struct sockaddr*>(&addr)->sa_family == AF_INET) {
    const struct sockaddr_in* s = reinterpret_cast<const struct sockaddr_in*>(&addr);
    return IPAddress(static_cast<uint32_t>(s->sin_addr.s_addr));
  }

#if CONFIG_LWIP_IPV6
  if (reinterpret_cast<struct sockaddr*>(&addr)->sa_family == AF_INET6) {
    const struct sockaddr_in6* saddr6 = reinterpret_cast<const struct sockaddr_in6*>(&addr);
    if (IN6_IS_ADDR_V4MAPPED(saddr6->sin6_addr.un.u32_addr)) {
      return IPAddress(IPv4, const_cast<uint8_t*>(saddr6->sin6_addr.s6_addr) + IPADDRESS_V4_BYTES_INDEX);
    } else {
      return IPAddress(IPv6, const_cast<uint8_t*>(saddr6->sin6_addr.s6_addr), saddr6->sin6_scope_id);
    }
  }
  log_e("NetworkClient::remoteIP Not AF_INET or AF_INET6?");
#endif
  return IPAddress(0, 0, 0, 0);
}

uint16_t NetworkClient::remotePort(int fd) const {
  if (UNLIKELY(fd < 0)) {
    return 0;
  }
  struct sockaddr_storage addr = {};
  socklen_t len = sizeof(addr);
  if (UNLIKELY(getpeername(fd, reinterpret_cast<struct sockaddr*>(&addr), &len) < 0)) {
    return 0;
  }
#if CONFIG_LWIP_IPV6
  if (reinterpret_cast<struct sockaddr*>(&addr)->sa_family == AF_INET6) {
    const struct sockaddr_in6* s6 = reinterpret_cast<const struct sockaddr_in6*>(&addr);
    return ntohs(s6->sin6_port);
  }
#endif
  const struct sockaddr_in* s = reinterpret_cast<const struct sockaddr_in*>(&addr);
  return ntohs(s->sin_port);
}

IPAddress NetworkClient::remoteIP() const {
  return remoteIP(fd());
}

uint16_t NetworkClient::remotePort() const {
  return remotePort(fd());
}

IPAddress NetworkClient::localIP(int fd) const {
  if (UNLIKELY(fd < 0)) {
    return IPAddress(0, 0, 0, 0);
  }
  struct sockaddr_storage addr = {};
  socklen_t len = sizeof(addr);
  if (UNLIKELY(getsockname(fd, reinterpret_cast<struct sockaddr*>(&addr), &len) < 0)) {
    return IPAddress(0, 0, 0, 0);
  }

  if (reinterpret_cast<struct sockaddr*>(&addr)->sa_family == AF_INET) {
    const struct sockaddr_in* s = reinterpret_cast<const struct sockaddr_in*>(&addr);
    return IPAddress(static_cast<uint32_t>(s->sin_addr.s_addr));
  }

#if CONFIG_LWIP_IPV6
  if (reinterpret_cast<struct sockaddr*>(&addr)->sa_family == AF_INET6) {
    const struct sockaddr_in6* saddr6 = reinterpret_cast<const struct sockaddr_in6*>(&addr);
    if (IN6_IS_ADDR_V4MAPPED(saddr6->sin6_addr.un.u32_addr)) {
      return IPAddress(IPv4, const_cast<uint8_t*>(saddr6->sin6_addr.s6_addr) + IPADDRESS_V4_BYTES_INDEX);
    } else {
      return IPAddress(IPv6, const_cast<uint8_t*>(saddr6->sin6_addr.s6_addr), saddr6->sin6_scope_id);
    }
  }
  log_e("NetworkClient::localIP Not AF_INET or AF_INET6?");
#endif
  return IPAddress(0, 0, 0, 0);
}

uint16_t NetworkClient::localPort(int fd) const {
  if (UNLIKELY(fd < 0)) {
    return 0;
  }
  struct sockaddr_storage addr = {};
  socklen_t len = sizeof(addr);
  if (UNLIKELY(getsockname(fd, reinterpret_cast<struct sockaddr*>(&addr), &len) < 0)) {
    return 0;
  }
#if CONFIG_LWIP_IPV6
  if (reinterpret_cast<struct sockaddr*>(&addr)->sa_family == AF_INET6) {
    const struct sockaddr_in6* s6 = reinterpret_cast<const struct sockaddr_in6*>(&addr);
    return ntohs(s6->sin6_port);
  }
#endif
  const struct sockaddr_in* s = reinterpret_cast<const struct sockaddr_in*>(&addr);
  return ntohs(s->sin_port);
}

IPAddress NetworkClient::localIP() const {
  return localIP(fd());
}

uint16_t NetworkClient::localPort() const {
  return localPort(fd());
}

bool NetworkClient::operator==(const NetworkClient& rhs) {
  return clientSocketHandle == rhs.clientSocketHandle && remotePort() == rhs.remotePort() &&
         remoteIP() == rhs.remoteIP();
}

int NetworkClient::fd() const {
  if (UNLIKELY(clientSocketHandle == nullptr)) {
    return -1;
  }
  return clientSocketHandle->fd();
}

void NetworkClient::setSSE(bool sse) {
  _sse = sse;
}

bool NetworkClient::isSSE() {
  return _sse;
}
