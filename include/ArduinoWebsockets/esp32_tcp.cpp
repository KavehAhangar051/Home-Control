#ifdef ESP32

#include <tiny_websockets/network/esp32/esp32_tcp.hpp>
#include <lwip/sockets.h>
#include <lwip/netdb.h>
#include <cstring>

#undef accept
#undef bind
#undef close
#undef connect
#undef listen
#undef poll
#undef read
#undef recv
#undef send
#undef write

namespace websockets {
namespace network {

namespace {

inline int esp32TcpAcceptRaw(int listenFd) {
#if CONFIG_LWIP_IPV6
  struct sockaddr_in6 clientAddr {};
  socklen_t clientLen = sizeof(clientAddr);
#else
  struct sockaddr_in clientAddr {};
  socklen_t clientLen = sizeof(clientAddr);
#endif
  return lwip_accept(listenFd, reinterpret_cast<struct sockaddr*>(&clientAddr), &clientLen);
}

inline void esp32TcpCloseFd(int& fd) {
  if (fd >= 0) {
    lwip_close(fd);
    fd = -1;
  }
}

} // namespace

bool Esp32TcpServer::poll() {
  if (_listenFd < 0) return false;
  if (_acceptedFd >= 0) return true;
  _acceptedFd = esp32TcpAcceptRaw(_listenFd);
  return _acceptedFd >= 0;
}

bool Esp32TcpServer::listen(const uint16_t port) {
  if (_listenFd >= 0) {
    close();
  }
  const int enable = 1;
  int fd = -1;
#if CONFIG_LWIP_IPV6
  fd = lwip_socket(AF_INET6, SOCK_STREAM, 0);
  if (fd >= 0) {
    lwip_setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &enable, sizeof(enable));
    struct sockaddr_in6 addr {};
    addr.sin6_family = AF_INET6;
    addr.sin6_port = htons(port);
    if (lwip_bind(fd, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr)) < 0 || lwip_listen(fd, 4) < 0) {
      esp32TcpCloseFd(fd);
    }
  }
#endif
  if (fd < 0) {
    fd = lwip_socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) {
      return false;
    }
    lwip_setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &enable, sizeof(enable));
    struct sockaddr_in addr {};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(port);
    if (lwip_bind(fd, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr)) < 0 || lwip_listen(fd, 4) < 0) {
      esp32TcpCloseFd(fd);
      return false;
    }
  }
  lwip_fcntl(fd, F_SETFL, O_NONBLOCK);
  _listenFd = fd;
  _acceptedFd = -1;
  return true;
}

TcpClient* Esp32TcpServer::accept() {
  if (_listenFd >= 0) {
    int clientFd = -1;
    if (_acceptedFd >= 0) {
      clientFd = _acceptedFd;
      _acceptedFd = -1;
    } else {
      clientFd = esp32TcpAcceptRaw(_listenFd);
    }
    if (clientFd >= 0) {
      int val = 1;
      lwip_setsockopt(clientFd, SOL_SOCKET, SO_KEEPALIVE, &val, sizeof(val));
      lwip_setsockopt(clientFd, IPPROTO_TCP, TCP_NODELAY, &val, sizeof(val));
      WiFiClient client(clientFd);
      client.setNoDelay(true);
      client.setTimeout(150);
      return new Esp32TcpClient{client};
    }
  }
  return new Esp32TcpClient;
}

void Esp32TcpServer::close() {
  esp32TcpCloseFd(_acceptedFd);
  esp32TcpCloseFd(_listenFd);
}

} // namespace network
} // namespace websockets

#endif // #ifdef ESP32
