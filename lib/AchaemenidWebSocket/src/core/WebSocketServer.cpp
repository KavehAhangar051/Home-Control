#include "WebSocketServer.h"
#include "WebSocketConfig.h"
#include "../parsers/WsServerParser.h"
#include <Optimization/CompilerTraits.h>
#include <Timer/Optimization/TimerAsm.h>
#include <utility>

namespace uniuno {

AchaemenidWebSocketServer::AchaemenidWebSocketServer(IEventDispatcher* dispatcher, StateProvider stateProvider)
    : dispatcher_(dispatcher), parser_(dispatcher_, std::move(stateProvider)) {}

AchaemenidWebSocketServer::~AchaemenidWebSocketServer() {
  serverTaskHandle_.cancel();
}

void AchaemenidWebSocketServer::attachExecutor(Executor* executor) {
  serverTaskHandle_.cancel();
  if (executor == nullptr) return;
  serverTaskHandle_ =
      executor->executeRawEventDriven(&AchaemenidWebSocketServer::serverTaskThunk, this,
                                      clientCount > 0U ? TaskPriority::Normal : TaskPriority::Background);
  if (_isStarted) {
    serverTaskHandle_.scheduleAfter(clientCount > 0U ? WS_SERVER_POLL_INTERVAL_MS : WS_SERVER_ACCEPT_INTERVAL_MS);
  }
}

void AchaemenidWebSocketServer::syncTaskPriority() {
  if (serverTaskHandle_.isValid()) {
    serverTaskHandle_.setPriority(clientCount > 0U ? TaskPriority::Normal : TaskPriority::Background);
  }
}

AsyncState AchaemenidWebSocketServer::serverTaskThunk(void* ctx) {
  auto* self = static_cast<AchaemenidWebSocketServer*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->pollAsyncStep();
  }
  return AsyncState::Pending;
}

void AchaemenidWebSocketServer::setBinaryHandler(BinaryMessageHandler handler) {
  binaryHandler_ = std::move(handler);
}

#if (defined(ESP32) && ACHAEMENID_ENABLE_BLE) || defined(UNIUNO_NATIVE_TEST)
bool AchaemenidWebSocketServer::handleExternalMessage(const char* data, String* response) {
  return parser_.parseMessage(data, response);
}
#endif

bool AchaemenidWebSocketServer::hasActiveDashboardClients() const {
  if (!_isStarted || clientCount == 0) return false;
  for (uint8_t i = 0; i < clientCount; ++i) {
    if (clientIdentified_[i]) {
      return true;
    }
  }
  return false;
}

void AchaemenidWebSocketServer::begin(uint16_t port) {
  if (_isStarted) return;
  server.listen(port);
  _isStarted = true;
  const uint32_t nowCycles = uniuno::asm_opt::get_cpu_cycle_count();
  _lastAcceptCycle = nowCycles;
  _lastClientPollCycle = nowCycles;
  _lastAcceptMs = static_cast<uint32_t>(millis());
  if (serverTaskHandle_.isValid()) {
    serverTaskHandle_.scheduleAfter(WS_SERVER_ACCEPT_INTERVAL_MS);
  }
  Serial.printf("[LocalWS] Server started on port %d\n", port);
}

void AchaemenidWebSocketServer::acceptPendingClients() {
  if (clientCount < WS_SERVER_MAX_CLIENTS && server.poll()) {
    const uint8_t idx = clientCount;
    clients[idx] = server.accept();
    clientIdentified_[idx] = false;
    clientCount++;
    if (clientCount == 1U) {
      syncTaskPriority();
    }

    Serial.printf("[LocalWS] New client connected (slot %d/%d)\n", idx + 1, WS_SERVER_MAX_CLIENTS);

    clients[idx].onMessage([this, idx](const websockets::WebsocketsMessage& msg) { this->handleMessage(idx, msg); });
    clients[idx].onEvent(
        [this, idx](websockets::WebsocketsEvent event, const String& data) { this->handleEvent(idx, event, data); });
  }
}

void AchaemenidWebSocketServer::pollConnectedClients() {
  const uint8_t prevCount = clientCount;
  for (uint8_t i = 0; i < clientCount;) {
    if (clients[i].available()) {
      clients[i].poll();
      ++i;
    } else {
      Serial.printf("[LocalWS] Client %d disconnected\n", i + 1);
      if (i < clientCount - 1) {
        const uint8_t lastIdx = clientCount - 1;
        clients[i] = std::move(clients[lastIdx]);
        clientIdentified_[i] = clientIdentified_[lastIdx];
        clientIdentified_[lastIdx] = false;
        clients[i].onMessage([this, i](const websockets::WebsocketsMessage& msg) { this->handleMessage(i, msg); });
        clients[i].onEvent(
            [this, i](websockets::WebsocketsEvent event, const String& data) { this->handleEvent(i, event, data); });
      } else {
        clientIdentified_[i] = false;
      }
      clientCount--;
    }
  }
  if (prevCount > 0U && clientCount == 0U) {
    syncTaskPriority();
  }
}

void AchaemenidWebSocketServer::pollAsyncStep() {
  if (UNLIKELY(!_isStarted)) return;

  const uint32_t nowMs = static_cast<uint32_t>(millis());
  if (clientCount == 0U) {
    acceptPendingClients();
    _lastAcceptMs = nowMs;
  } else {
    pollConnectedClients();
    if (clientCount < WS_SERVER_MAX_CLIENTS &&
        uniuno::asm_opt::is_timer_expired(nowMs, _lastAcceptMs + WS_SERVER_ACCEPT_INTERVAL_MS)) {
      acceptPendingClients();
      _lastAcceptMs = nowMs;
    }
  }

  if (serverTaskHandle_.isValid()) {
    serverTaskHandle_.scheduleAfter(clientCount > 0U ? WS_SERVER_POLL_INTERVAL_MS : WS_SERVER_ACCEPT_INTERVAL_MS);
  }
}

/**
 * @brief High-performance server loop with CCOUNT hardware cycle throttling.
 * Reads Xtensa CCOUNT in 1 cycle (zero millis() 64-bit divisions) and throttles
 * server.poll() (which invokes yield()) to 50ms intervals.
 */
HOT_PATH void AchaemenidWebSocketServer::loop() {
  if (UNLIKELY(!_isStarted)) return;

  const uint32_t nowCycles = uniuno::asm_opt::get_cpu_cycle_count();

  // 1. Throttled Acceptance of New Clients (every 50ms ~ 20 Hz) via 1-cycle CCOUNT
  if (clientCount < WS_SERVER_MAX_CLIENTS &&
      UNLIKELY(uniuno::asm_opt::is_cycle_interval_elapsed(
          nowCycles, _lastAcceptCycle, uniuno::asm_opt::ms_to_cycles(WS_SERVER_ACCEPT_INTERVAL_MS)))) {
    acceptPendingClients();
  }

  // 2. Throttled Polling of Connected Clients (every 15ms ~ 66 Hz) via 1-cycle CCOUNT
  if (clientCount > 0 &&
      UNLIKELY(uniuno::asm_opt::is_cycle_interval_elapsed(nowCycles, _lastClientPollCycle,
                                                          uniuno::asm_opt::ms_to_cycles(WS_SERVER_POLL_INTERVAL_MS)))) {
    pollConnectedClients();
  }
}

void AchaemenidWebSocketServer::handleMessage(uint8_t idx, const websockets::WebsocketsMessage& msg) {
  if (idx >= WS_SERVER_MAX_CLIENTS) return;
  if (msg.isText()) {
    if (parser_.parseMessage(msg.c_str(), clients[idx])) {
      clientIdentified_[idx] = true;
    }
  } else if (msg.isBinary() && msg.length() > 0 && binaryHandler_) {
    clientIdentified_[idx] = true;
    binaryHandler_(reinterpret_cast<const uint8_t*>(msg.c_str()), static_cast<size_t>(msg.length()));
  }
}

void AchaemenidWebSocketServer::handleEvent(uint8_t idx, websockets::WebsocketsEvent event, const String& /*data*/) {
  if (event == websockets::WebsocketsEvent::ConnectionClosed) {
    if (idx < WS_SERVER_MAX_CLIENTS) {
      clientIdentified_[idx] = false;
    }
    Serial.printf("[LocalWS] Connection closed (slot %d)\n", idx + 1);
  }
}

void AchaemenidWebSocketServer::broadcastState(const String& stateJson) {
  broadcastState(stateJson.c_str());
}

void AchaemenidWebSocketServer::broadcastState(const char* stateJson) {
  for (uint8_t i = 0; i < clientCount; ++i) {
    if (clients[i].available()) {
      clients[i].send(stateJson);
    }
  }
}

} // namespace uniuno
