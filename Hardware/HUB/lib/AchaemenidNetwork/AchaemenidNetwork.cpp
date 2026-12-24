#include "AchaemenidNetwork.h"
#include <Arduino.h>
#include <Utilities/logging.h>
#include <WiFi.h>
#include <time.h>

namespace uniuno {

AchaemenidNetwork::AchaemenidNetwork(WiFiAdapter* wifiAdapter)
    : _wifiAdapter(wifiAdapter), _wifiConnector(wifiAdapter), _connectionFuture(Future<void, void, Error>::resolve()),
      _connected(false) {}

AchaemenidNetwork::~AchaemenidNetwork() {
  // No dynamic memory to clean up anymore! Zero-Allocation Architecture.
}

void AchaemenidNetwork::add_access_point(const char* ssid, const char* password) {
  _wifiConnector.add_access_point(ssid, password);
}

Future<void, void, Error> AchaemenidNetwork::connectAsync() {
  _connected = false;
  INFO("[AchaemenidNetwork] Async connection to added SSIDs...");

  // WiFi.setSleep(false) is already handled in ESP32WiFiAdapter::mode()

  return _wifiConnector.connect().and_then([this] {
    this->_connected = true;
    IPAddress ip = WiFi.localIP();
    INFOF(FMT_COMPILE("[AchaemenidNetwork] Successfully connected to WiFi! Network: {}, IP: {:d}.{:d}.{:d}.{:d}"),
          WiFi.SSID().c_str(), ip[0], ip[1], ip[2], ip[3]);
#ifdef ESP32
    static bool sntpConfigured = false;
    if (!sntpConfigured) {
      configTime(0, 0, "pool.ntp.org", "time.cloudflare.com", "time.google.com");
      sntpConfigured = true;
      INFO("[Time] SNTP synchronization started for TLS certificate validation.");
    }
#endif
  });
}

} // namespace uniuno
