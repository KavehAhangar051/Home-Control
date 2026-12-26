/*
  Server.cpp - Server class for Raspberry Pi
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
#include "NetworkServer.h"
#include "NetworkAsm.h"
#include <lwip/sockets.h>
#include <lwip/netdb.h>

#undef write
#undef close

static inline void networkServerCloseFd(int fd) {
  if (fd >= 0) {
#ifdef ESP_IDF_VERSION_MAJOR
    lwip_close(fd);
#else
    lwip_close_r(fd);
#endif
  }
}

static inline int networkServerAcceptRaw(int listenFd) {
#ifdef ESP_IDF_VERSION_MAJOR
  return lwip_accept(listenFd, nullptr, nullptr);
#else
  return lwip_accept_r(listenFd, nullptr, nullptr);
#endif
}

int NetworkServer::setTimeout(uint32_t seconds) {
  if (UNLIKELY(sockfd < 0)) {
    return -1;
  }
  struct timeval tv;
  tv.tv_sec = static_cast<time_t>(seconds);
  tv.tv_usec = 0;
  if (setsockopt(sockfd, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<char*>(&tv), sizeof(struct timeval)) < 0) {
    return -1;
  }
  return setsockopt(sockfd, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<char*>(&tv), sizeof(struct timeval));
}

NetworkClient NetworkServer::available() {
  return accept();
}

NetworkClient NetworkServer::accept() {
  if (UNLIKELY(!_listening || sockfd < 0)) {
    return NetworkClient();
  }
  int client_sock;
  if (_accepted_sockfd >= 0) {
    client_sock = _accepted_sockfd;
    _accepted_sockfd = -1;
  } else {
    client_sock = networkServerAcceptRaw(sockfd);
  }
  if (client_sock >= 0) {
    int val = 1;
    if (setsockopt(client_sock, SOL_SOCKET, SO_KEEPALIVE, reinterpret_cast<char*>(&val), sizeof(int)) == ESP_OK) {
      val = _noDelay ? 1 : 0;
      if (setsockopt(client_sock, IPPROTO_TCP, TCP_NODELAY, reinterpret_cast<char*>(&val), sizeof(int)) == ESP_OK) {
        return NetworkClient(client_sock);
      }
    }
    // Prevent socket FD leak if setsockopt fails on accepted client
    networkServerCloseFd(client_sock);
  }
  return NetworkClient();
}

void NetworkServer::begin(uint16_t port) {
  begin(port, 1);
}

void NetworkServer::begin(uint16_t port, int enable) {
  if (_listening) {
    return;
  }
  if (port != 0U) {
    _port = port;
  }
#if CONFIG_LWIP_IPV6
  struct sockaddr_in6 server = {};
  sockfd = socket(AF_INET6, SOCK_STREAM, 0);
  if (UNLIKELY(sockfd < 0)) {
    return;
  }
  setsockopt(sockfd, SOL_SOCKET, SO_REUSEADDR, &enable, sizeof(int));
  server.sin6_family = AF_INET6;
  // Only fill in sin6_addr when an explicit bind address was requested; otherwise leave it
  // all-zero so the socket binds to the "::" wildcard (listen on every interface).
  if (_addr != IPAddress()) {
    if (_addr.type() == IPv4) {
      server.sin6_addr.s6_addr[10] = 0xFF;
      server.sin6_addr.s6_addr[11] = 0xFF;
      memcpy(server.sin6_addr.s6_addr + 12, reinterpret_cast<uint8_t*>(&_addr[0]), 4);
    } else {
      memcpy(server.sin6_addr.s6_addr, reinterpret_cast<uint8_t*>(&_addr[0]), 16);
    }
  }
  server.sin6_port = htons(_port);
#else
  struct sockaddr_in server = {};
  server.sin_family = AF_INET;
  sockfd = socket(AF_INET, SOCK_STREAM, 0);
  if (UNLIKELY(sockfd < 0)) {
    return;
  }
  setsockopt(sockfd, SOL_SOCKET, SO_REUSEADDR, &enable, sizeof(int));
  memcpy(reinterpret_cast<uint8_t*>(&(server.sin_addr.s_addr)), reinterpret_cast<uint8_t*>(&_addr[0]), 4);
  server.sin_port = htons(_port);
#endif
  if (bind(sockfd, reinterpret_cast<struct sockaddr*>(&server), sizeof(server)) < 0) {
    networkServerCloseFd(sockfd);
    sockfd = -1;
    return;
  }
  if (listen(sockfd, _max_clients) < 0) {
    networkServerCloseFd(sockfd);
    sockfd = -1;
    return;
  }
  fcntl(sockfd, F_SETFL, O_NONBLOCK);
  _listening = true;
  _accepted_sockfd = -1;
}

void NetworkServer::setNoDelay(bool nodelay) {
  _noDelay = nodelay;
}

bool NetworkServer::getNoDelay() {
  return _noDelay;
}

NETWORKCORE_S3_IRAM bool NetworkServer::hasClient() {
  if (UNLIKELY(!_listening || sockfd < 0)) {
    return false;
  }
  if (_accepted_sockfd >= 0) {
    return true;
  }
  _accepted_sockfd = networkServerAcceptRaw(sockfd);
  return _accepted_sockfd >= 0;
}

void NetworkServer::end() {
  networkServerCloseFd(_accepted_sockfd);
  _accepted_sockfd = -1;
  networkServerCloseFd(sockfd);
  sockfd = -1;
  _listening = false;
}

void NetworkServer::close() {
  end();
}

void NetworkServer::stop() {
  end();
}
