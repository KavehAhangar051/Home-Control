#include "WebSocketServer.h"
#include <Utilities/modern_format.h>
#include "WebSocketConfig.h"
#include "../parsers/WsServerParser.h"
#include <Optimization/CompilerTraits.h>
#include <Timer/Optimization/TimerAsm.h>
#include <cstring>
#include <utility>
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
#if defined(__has_include) && __has_include(<lwip_sock_rx_hook.h>)
#include <lwip_sock_rx_hook.h>
#endif
#endif

#if defined(ESP32) && defined(IRAM_ATTR)
#define WS_SERVER_IRAM IRAM_ATTR
#else
#define WS_SERVER_IRAM
#endif

namespace uniuno {

#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
static constexpr TaskPriority kWsActivePriority = TaskPriority::Realtime;
#else
static constexpr TaskPriority kWsActivePriority = TaskPriority::Normal;
#endif

AchaemenidWebSocketServer::AchaemenidWebSocketServer(IEventDispatcher* dispatcher, StateProvider stateProvider)
    : dispatcher_(dispatcher), parser_(dispatcher_, std::move(stateProvider)) {}

AchaemenidWebSocketServer::~AchaemenidWebSocketServer() {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
  if (serverListenFd_ >= 0) {
    lwip_unregister_sock_rx_hook(serverListenFd_);
    serverListenFd_ = -1;
  }
  for (uint8_t i = 0; i < clientCount; ++i) {
    const int cfd = clients[i].getSocket();
    if (cfd >= 0) {
      lwip_unregister_sock_rx_hook(cfd);
    }
  }
#endif
  serverTaskHandle_.cancel();
}

#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
IRAM_ATTR
#endif
void AchaemenidWebSocketServer::onLwipSocketRx(int fd, void* ctx) {
  auto* self = static_cast<AchaemenidWebSocketServer*>(ctx);
  if (LIKELY(self != nullptr)) {
    if (UNLIKELY(fd == self->serverListenFd_)) {
      self->pendingAccept_.store(true, std::memory_order_release);
    }
    if (LIKELY(self->serverTaskHandle_.isValid())) {
      self->serverTaskHandle_.wake();
    }
  }
}

void AchaemenidWebSocketServer::attachExecutor(Executor* executor) {
  serverTaskHandle_.cancel();
  if (executor == nullptr) return;
  serverTaskHandle_ = executor->executeRawEventDriven(&AchaemenidWebSocketServer::serverTaskThunk, this,
                                                      clientCount > 0U ? kWsActivePriority : TaskPriority::Background);
  if (_isStarted) {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
    serverTaskHandle_.scheduleAfter(WS_SERVER_FALLBACK_POLL_MS);
#else
    serverTaskHandle_.scheduleAfter(clientCount > 0U ? WS_SERVER_POLL_INTERVAL_MS : WS_SERVER_ACCEPT_INTERVAL_MS);
#endif
  }
}

void AchaemenidWebSocketServer::syncTaskPriority() {
  if (serverTaskHandle_.isValid()) {
    serverTaskHandle_.setPriority(clientCount > 0U ? kWsActivePriority : TaskPriority::Background);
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
  serverListenFd_ = server.getSocket();
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
  if (serverListenFd_ >= 0) {
    lwip_register_sock_rx_hook(serverListenFd_, &AchaemenidWebSocketServer::onLwipSocketRx, this);
  }
#endif
  const uint32_t nowCycles = uniuno::asm_opt::get_cpu_cycle_count();
  _lastAcceptCycle = nowCycles;
  _lastClientPollCycle = nowCycles;
  _lastAcceptMs = static_cast<uint32_t>(millis());
  if (serverTaskHandle_.isValid()) {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
    serverTaskHandle_.scheduleAfter(WS_SERVER_FALLBACK_POLL_MS);
#else
    serverTaskHandle_.scheduleAfter(WS_SERVER_ACCEPT_INTERVAL_MS);
#endif
  }
  uniuno::fmt_util::serialPrintf("[LocalWS] Server started on port %d\n", port);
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

    uniuno::fmt_util::serialPrintf("[LocalWS] New client connected (slot %d/%d)\n", idx + 1, WS_SERVER_MAX_CLIENTS);

    clients[idx].onMessage([this, idx](const websockets::WebsocketsMessage& msg) { this->handleMessage(idx, msg); });
    clients[idx].onEvent(
        [this, idx](websockets::WebsocketsEvent event, const String& data) { this->handleEvent(idx, event, data); });

#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
    const int clientFd = clients[idx].getSocket();
    if (clientFd >= 0) {
      lwip_register_sock_rx_hook(clientFd, &AchaemenidWebSocketServer::onLwipSocketRx, this);
    }
    // Drain any initial frame (e.g. client_hello) that arrived between accept() and hook registration.
    if (clients[idx].isOpen()) {
      clients[idx].poll();
    }
#endif
  }
}

WS_SERVER_IRAM void AchaemenidWebSocketServer::pollConnectedClients() {
  const uint8_t prevCount = clientCount;
  for (uint8_t i = 0; i < clientCount;) {
    // Poll directly without a preceding recv(MSG_PEEK) available() probe:
    // poll() drains ready frames in zero-peek mode and only probes liveness when idle.
    clients[i].poll();
    if (LIKELY(clients[i].isOpen())) {
      ++i;
    } else {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
      const int closedFd = clients[i].getSocket();
      if (closedFd >= 0) {
        lwip_unregister_sock_rx_hook(closedFd);
      }
#endif
      uniuno::fmt_util::serialPrintf("[LocalWS] Client %d disconnected\n", i + 1);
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

WS_SERVER_IRAM void AchaemenidWebSocketServer::pollAsyncStep() {
  if (UNLIKELY(!_isStarted)) return;

  const bool acceptWoken = pendingAccept_.exchange(false, std::memory_order_acquire);

  if (clientCount == 0U) {
    acceptPendingClients();
#if defined(__XTENSA__) || defined(ESP32)
    _lastAcceptCycle = uniuno::xtensa_asm::asm_ccount();
#else
    _lastAcceptMs = static_cast<uint32_t>(millis());
#endif
  } else {
    pollConnectedClients();
    if (clientCount < WS_SERVER_MAX_CLIENTS) {
#if defined(__XTENSA__) || defined(ESP32)
      const uint32_t nowCycles = uniuno::xtensa_asm::asm_ccount();
      if (UNLIKELY(acceptWoken || static_cast<uint32_t>(nowCycles - _lastAcceptCycle) >=
                                      uniuno::xtensa_asm::ms_to_cycles(WS_SERVER_ACCEPT_INTERVAL_MS))) {
        acceptPendingClients();
        _lastAcceptCycle = nowCycles;
      }
#else
      const uint32_t nowMs = static_cast<uint32_t>(millis());
      if (acceptWoken || uniuno::asm_opt::is_timer_expired(nowMs, _lastAcceptMs + WS_SERVER_ACCEPT_INTERVAL_MS)) {
        acceptPendingClients();
        _lastAcceptMs = nowMs;
      }
#endif
    }
  }

  if (serverTaskHandle_.isValid()) {
#if defined(ESP_LWIP_HAS_SOCK_RX_HOOK) && ESP_LWIP_HAS_SOCK_RX_HOOK
    serverTaskHandle_.scheduleAfter(WS_SERVER_FALLBACK_POLL_MS);
#else
    serverTaskHandle_.scheduleAfter(clientCount > 0U ? WS_SERVER_POLL_INTERVAL_MS : WS_SERVER_ACCEPT_INTERVAL_MS);
#endif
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
    uniuno::fmt_util::serialPrintf("[LocalWS] Connection closed (slot %d)\n", idx + 1);
  }
}

void AchaemenidWebSocketServer::broadcastState(const String& stateJson) {
  broadcastState(stateJson.c_str(), stateJson.length());
}

void AchaemenidWebSocketServer::broadcastState(const char* stateJson) {
  if (UNLIKELY(stateJson == nullptr || clientCount == 0U)) return;
  broadcastState(stateJson, std::strlen(stateJson));
}

void AchaemenidWebSocketServer::broadcastState(const char* stateJson, size_t len) {
  if (UNLIKELY(stateJson == nullptr || len == 0U || clientCount == 0U)) return;
  for (uint8_t i = 0; i < clientCount; ++i) {
    if (LIKELY(clients[i].isOpen())) {
      clients[i].send(stateJson, len);
    }
  }
}

WS_SERVER_IRAM void AchaemenidWebSocketServer::broadcastBinary(const uint8_t* data, size_t len) {
  if (UNLIKELY(data == nullptr || len == 0U || clientCount == 0U)) return;
  const char* raw = reinterpret_cast<const char*>(data);
  for (uint8_t i = 0; i < clientCount; ++i) {
    if (LIKELY(clients[i].isOpen())) {
      clients[i].sendBinary(raw, len);
    }
  }
}

} // namespace uniuno
