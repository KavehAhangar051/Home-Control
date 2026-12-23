#pragma once

#include <ArduinoWebsockets.h>
#include <Core/Async/Executor.h>
#include <Events/IEventDispatcher.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/FastFunction.h>
#include <atomic>
#include "WebSocketConfig.h"
#include "../parsers/WsServerParser.h"

#define WS_SERVER_MAX_CLIENTS 4

namespace uniuno {

/**
 * @brief Lightweight local WebSocket server with zero-latency LwIP RX wakeup
 *        (when compiled against vendored LwIP) and adaptive fallback polling.
 */
class AchaemenidWebSocketServer {
public:
  using BinaryMessageHandler = FastFunction<void(const uint8_t* payload, size_t len), ACHAEMENID_CALLBACK_SBO_BYTES>;

  AchaemenidWebSocketServer(IEventDispatcher* dispatcher, StateProvider stateProvider);
  ~AchaemenidWebSocketServer();

  void attachExecutor(Executor* executor);
  void begin(uint16_t port);
  HOT_PATH void loop();
  void setBinaryHandler(BinaryMessageHandler handler);
#if (defined(ESP32) && ACHAEMENID_ENABLE_BLE) || defined(UNIUNO_NATIVE_TEST)
  bool handleExternalMessage(const char* data, String* response);
#endif
  bool hasActiveDashboardClients() const;
  void broadcastState(const String& stateJson);
  void broadcastState(const char* stateJson);
  void broadcastState(const char* stateJson, size_t len);
  void broadcastBinary(const uint8_t* data, size_t len);

private:
  static AsyncState serverTaskThunk(void* ctx);
  static void onLwipSocketRx(int fd, void* ctx);
  void syncTaskPriority();
  void acceptPendingClients();
  void pollConnectedClients();
  void pollAsyncStep();
  void handleMessage(uint8_t idx, const websockets::WebsocketsMessage& msg);
  void handleEvent(uint8_t idx, websockets::WebsocketsEvent event, const String& data);

  websockets::WebsocketsServer server;
  websockets::WebsocketsClient clients[WS_SERVER_MAX_CLIENTS];
  bool clientIdentified_[WS_SERVER_MAX_CLIENTS]{};
  uint8_t clientCount = 0;
  bool _isStarted = false;
  int serverListenFd_ = -1;
  std::atomic<bool> pendingAccept_{false};
  uint32_t _lastAcceptCycle = 0;
  uint32_t _lastClientPollCycle = 0;
  uint32_t _lastAcceptMs = 0;
  TaskHandle serverTaskHandle_;
  IEventDispatcher* dispatcher_;
  WsServerParser parser_;
  BinaryMessageHandler binaryHandler_;
};

} // namespace uniuno
