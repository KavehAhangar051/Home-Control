#pragma once

#include <ArduinoWebsockets.h>
#include <Events/IEventDispatcher.h>
#include "../core/WebSocketConfig.h"
#include <Optimization/CompilerTraits.h>

namespace uniuno {

/**
 * @brief Parses local dashboard commands received by the WebSocket server.
 */
class WsServerParser {
public:
  WsServerParser(IEventDispatcher* dispatcher = nullptr, StateProvider stateProvider = nullptr);

  void init(IEventDispatcher* dispatcher, StateProvider stateProvider) {
    _dispatcher = dispatcher;
    _stateProvider = std::move(stateProvider);
  }

  HOT_PATH bool parseMessage(const char* data, websockets::WebsocketsClient& client);
  HOT_PATH bool parseMessage(const char* data, String* response);
  HOT_PATH bool parseMessage(const String& data, websockets::WebsocketsClient& client);

private:
  HOT_PATH bool parseMessageInternal(const char* data, websockets::WebsocketsClient* client, String* response);
  IEventDispatcher* _dispatcher;
  StateProvider _stateProvider;
};

} // namespace uniuno
