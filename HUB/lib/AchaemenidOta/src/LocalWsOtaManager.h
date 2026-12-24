/**
 * @file LocalWsOtaManager.h
 * @brief Minimal-SRAM, zero-HTTP/TLS Local WebSocket firmware OTA updater.
 *
 * Streams chunks directly into the inactive OTA app partition via Arduino Update.h,
 * verifies SHA-256 incrementally before switching otadata, and never touches the NVS partition.
 */

#ifndef ACHAEMENID_LOCAL_WS_OTA_MANAGER_H
#define ACHAEMENID_LOCAL_WS_OTA_MANAGER_H

#include <AchaemenidBinaryProtocol.generated.h>
#include <Core/Async/Executor.h>
#include <cstddef>
#include <cstdint>
#include <Utilities/modern_format.h>
#include <string>

#ifndef ACHAEMENID_FW_VERSION
#define ACHAEMENID_FW_VERSION "1.0.0"
#endif

namespace uniuno {

using OtaReplyFn = void (*)(void* ctx, const char* json, size_t len);

class LocalWsOtaManager {
public:
  LocalWsOtaManager();
  ~LocalWsOtaManager();

  LocalWsOtaManager(const LocalWsOtaManager&) = delete;
  LocalWsOtaManager& operator=(const LocalWsOtaManager&) = delete;

  void attach(Executor* executor, OtaReplyFn replyFn, void* replyCtx);

  static bool isOtaOpcode(uint8_t opcode) noexcept {
    return opcode >= binary_protocol::OPCODE_OTA_BEGIN && opcode <= binary_protocol::OPCODE_OTA_ABORT;
  }

  void handleFrame(const uint8_t* payload, size_t len);
  bool isActive() const noexcept { return active_; }

private:
  void handleBegin(const uint8_t* payload, size_t len);
  void handleChunk(const uint8_t* payload, size_t len);
  void handleFinish();
  void handleAbort();
  void resetSession() noexcept;
  // Type-safe, overflow-safe OTA JSON reply formatting via {fmt}'s printf API.
  template <typename... Args> void sendReply(const char* fmt, const Args&... args) {
    if (replyFn_ == nullptr) return;
    const std::string text = uniuno::fmt_util::sprintf(fmt, args...);
    replyFn_(replyCtx_, text.data(), text.size());
  }
  void scheduleReboot();
  static AsyncState rebootTaskThunk(void* ctx);

  bool initSha256();
  bool updateSha256(const uint8_t* data, size_t len);
  bool finishSha256(uint8_t outDigest[32]);
  void freeSha256() noexcept;

  Executor* executor_ = nullptr;
  TaskHandle rebootTask_;
  OtaReplyFn replyFn_ = nullptr;
  void* replyCtx_ = nullptr;

  bool active_ = false;
  bool hashReady_ = false;
  uint32_t totalSize_ = 0U;
  uint32_t receivedBytes_ = 0U;
  uint8_t expectedSha256_[32]{};
  void* shaCtx_ = nullptr;
};

} // namespace uniuno

#endif // ACHAEMENID_LOCAL_WS_OTA_MANAGER_H
