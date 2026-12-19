#pragma once

#include <ArduinoWebsockets.h>
#include <Events/IEventDispatcher.h>
#include <Optimization/CompilerTraits.h>
#include <cstddef>

namespace uniuno {

/**
 * @brief Parses incoming binary automations and JSON configuration from Cloudflare WebSocket.
 */
class WsClientParser {
public:
  explicit WsClientParser(IEventDispatcher* dispatcher = nullptr);

  void setDispatcher(IEventDispatcher* dispatcher) { _dispatcher = dispatcher; }
  HOT_PATH void parseMessage(const websockets::WebsocketsMessage& message);
  HOT_PATH void parseRaw(const char* data, size_t len, bool isBinary);

private:
  IEventDispatcher* _dispatcher;
};

} // namespace uniuno
