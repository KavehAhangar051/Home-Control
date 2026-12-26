#pragma once

#ifdef ESP32

#include <tiny_websockets/internals/ws_common.hpp>
#include <tiny_websockets/network/tcp_client.hpp>
#include <tiny_websockets/network/tcp_server.hpp>
#include <tiny_websockets/network/generic_esp/generic_esp_clients.hpp>

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>

namespace websockets {
namespace network {
typedef GenericEspTcpClient<WiFiClient> Esp32TcpClient;

class SecuredEsp32TcpClient : public GenericEspTcpClient<WiFiClientSecure> {
public:
  void setCACert(const char* ca_cert) { this->client.setCACert(ca_cert); }

  void setCertificate(const char* client_ca) { this->client.setCertificate(client_ca); }

  void setPrivateKey(const char* private_key) { this->client.setPrivateKey(private_key); }
};

class Esp32TcpServer : public TcpServer {
public:
  Esp32TcpServer() = default;
  bool poll() override;
  bool listen(const uint16_t port) override;
  TcpClient* accept() override;
  bool available() override { return _listenFd >= 0; }
  void close() override;

  virtual ~Esp32TcpServer() {
    if (available()) close();
  }

  int getSocket() const override { return _listenFd; }

private:
  int _listenFd = -1;
  int _acceptedFd = -1;
};
} // namespace network
} // namespace websockets

#endif // #ifdef ESP32
