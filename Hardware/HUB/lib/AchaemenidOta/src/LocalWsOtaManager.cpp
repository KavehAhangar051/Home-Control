#include "LocalWsOtaManager.h"
#include <Optimization/PsramAlloc.h>
#include <Utilities/logging.h>
#include <cstdarg>
#include <cstdio>
#include <cstring>

#ifdef ESP32
#include <Arduino.h>
#include <Update.h>
#include <esp_idf_version.h>
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)
#include <psa/crypto.h>
#else
#include <mbedtls/sha256.h>
#endif
#endif

namespace uniuno {
namespace {

constexpr uint32_t kOtaRebootDelayMs = 450UL;

uint16_t readU16LE(const uint8_t* p) noexcept {
  return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
}

uint32_t readU32LE(const uint8_t* p) noexcept {
  return static_cast<uint32_t>(p[0]) | (static_cast<uint32_t>(p[1]) << 8) | (static_cast<uint32_t>(p[2]) << 16) |
         (static_cast<uint32_t>(p[3]) << 24);
}

bool constantTimeEquals32(const uint8_t a[32], const uint8_t b[32]) noexcept {
  uint8_t diff = 0U;
  for (size_t i = 0U; i < 32U; ++i) {
    diff |= static_cast<uint8_t>(a[i] ^ b[i]);
  }
  return diff == 0U;
}

} // namespace

LocalWsOtaManager::LocalWsOtaManager() = default;

LocalWsOtaManager::~LocalWsOtaManager() {
  if (rebootTask_.isValid()) {
    rebootTask_.cancel();
  }
  resetSession();
}

void LocalWsOtaManager::attach(Executor* executor, OtaReplyFn replyFn, void* replyCtx) {
  executor_ = executor;
  replyFn_ = replyFn;
  replyCtx_ = replyCtx;
  if (executor_ != nullptr) {
    if (rebootTask_.isValid()) {
      rebootTask_.cancel();
    }
    rebootTask_ = executor_->executeRawEventDriven(&LocalWsOtaManager::rebootTaskThunk, this, TaskPriority::Background);
  }
}

void LocalWsOtaManager::handleFrame(const uint8_t* payload, size_t len) {
  if (payload == nullptr || len == 0U) {
    return;
  }
  switch (payload[0]) {
  case binary_protocol::OPCODE_OTA_BEGIN:
    handleBegin(payload, len);
    break;
  case binary_protocol::OPCODE_OTA_CHUNK:
    handleChunk(payload, len);
    break;
  case binary_protocol::OPCODE_OTA_FINISH:
    handleFinish();
    break;
  case binary_protocol::OPCODE_OTA_ABORT:
    handleAbort();
    break;
  default:
    break;
  }
}

void LocalWsOtaManager::handleBegin(const uint8_t* payload, size_t len) {
#ifdef ESP32
  if (len < binary_protocol::OTA_BEGIN_FRAME_SIZE) {
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"begin\",\"ok\":false,\"err\":\"bad_len\"}");
    return;
  }

  const uint32_t totalSize = readU32LE(payload + 1);
  if (totalSize < 4096U) {
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"begin\",\"ok\":false,\"err\":\"bad_size\"}");
    return;
  }

  resetSession();
  std::memcpy(expectedSha256_, payload + 5, 32U);

  // Writes strictly to the inactive ota_0/ota_1 partition; NVS (0x9000) is never touched.
  if (!Update.begin(totalSize, U_FLASH)) {
    ERRORF("[OTA] Update.begin(%lu) failed: %s", static_cast<unsigned long>(totalSize), Update.errorString());
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"begin\",\"ok\":false,\"err\":\"begin_failed\"}");
    return;
  }

  if (!initSha256()) {
    Update.abort();
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"begin\",\"ok\":false,\"err\":\"hash_init_failed\"}");
    return;
  }

  totalSize_ = totalSize;
  receivedBytes_ = 0U;
  active_ = true;
  INFOF("[OTA] Session started (size=%lu B, fw=%s, NVS preserved)", static_cast<unsigned long>(totalSize),
        ACHAEMENID_FW_VERSION);
  sendReply("{\"type\":\"ota_ack\",\"stage\":\"begin\",\"ok\":true,\"offset\":0,\"chunkMax\":%u,\"fw\":\"%s\"}",
            static_cast<unsigned>(binary_protocol::MAX_OTA_CHUNK_BYTES), ACHAEMENID_FW_VERSION);
#else
  (void)payload;
  (void)len;
#endif
}

void LocalWsOtaManager::handleChunk(const uint8_t* payload, size_t len) {
#ifdef ESP32
  if (!active_) {
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"chunk\",\"ok\":false,\"err\":\"no_session\"}");
    return;
  }
  if (len < binary_protocol::OTA_CHUNK_HEADER_SIZE) {
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"chunk\",\"ok\":false,\"err\":\"bad_len\"}");
    return;
  }

  const uint32_t offset = readU32LE(payload + 1);
  const uint16_t chunkLen = readU16LE(payload + 5);
  if (chunkLen == 0U || chunkLen > binary_protocol::MAX_OTA_CHUNK_BYTES ||
      binary_protocol::OTA_CHUNK_HEADER_SIZE + chunkLen > len) {
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"chunk\",\"ok\":false,\"err\":\"bad_chunk\"}");
    return;
  }
  if (offset != receivedBytes_ || chunkLen > (totalSize_ - receivedBytes_)) {
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"chunk\",\"ok\":false,\"err\":\"bad_offset\",\"offset\":%lu}",
              static_cast<unsigned long>(receivedBytes_));
    return;
  }

  const uint8_t* data = payload + binary_protocol::OTA_CHUNK_HEADER_SIZE;
  const size_t written = Update.write(const_cast<uint8_t*>(data), chunkLen);
  if (written != chunkLen) {
    ERRORF("[OTA] Update.write failed at %lu: %s", static_cast<unsigned long>(offset), Update.errorString());
    resetSession();
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"chunk\",\"ok\":false,\"err\":\"write_failed\"}");
    return;
  }

  if (!updateSha256(data, chunkLen)) {
    resetSession();
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"chunk\",\"ok\":false,\"err\":\"hash_update_failed\"}");
    return;
  }

  receivedBytes_ += chunkLen;
  sendReply("{\"type\":\"ota_ack\",\"stage\":\"chunk\",\"ok\":true,\"offset\":%lu}",
            static_cast<unsigned long>(receivedBytes_));
#else
  (void)payload;
  (void)len;
#endif
}

void LocalWsOtaManager::handleFinish() {
#ifdef ESP32
  if (!active_) {
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"finish\",\"ok\":false,\"err\":\"no_session\"}");
    return;
  }
  if (receivedBytes_ != totalSize_) {
    resetSession();
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"finish\",\"ok\":false,\"err\":\"incomplete\"}");
    return;
  }

  uint8_t digest[32]{};
  if (!finishSha256(digest) || !constantTimeEquals32(digest, expectedSha256_)) {
    ERROR("[OTA] SHA-256 verification failed; aborting without touching active app");
    resetSession();
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"finish\",\"ok\":false,\"err\":\"sha256_mismatch\"}");
    return;
  }

  if (!Update.end(true)) {
    ERRORF("[OTA] Update.end failed: %s", Update.errorString());
    resetSession();
    sendReply("{\"type\":\"ota_ack\",\"stage\":\"finish\",\"ok\":false,\"err\":\"end_failed\"}");
    return;
  }

  active_ = false;
  totalSize_ = 0U;
  receivedBytes_ = 0U;
  INFO("[OTA] Verified and activated inactive OTA slot; rebooting shortly");
  sendReply("{\"type\":\"ota_ack\",\"stage\":\"finish\",\"ok\":true}");
  scheduleReboot();
#endif
}

void LocalWsOtaManager::handleAbort() {
  resetSession();
  sendReply("{\"type\":\"ota_ack\",\"stage\":\"abort\",\"ok\":true}");
}

void LocalWsOtaManager::resetSession() noexcept {
#ifdef ESP32
  if (active_) {
    Update.abort();
  }
#endif
  freeSha256();
  active_ = false;
  totalSize_ = 0U;
  receivedBytes_ = 0U;
  std::memset(expectedSha256_, 0, sizeof(expectedSha256_));
}

void LocalWsOtaManager::sendReply(const char* fmt, ...) {
  if (replyFn_ == nullptr) {
    return;
  }
  char buf[160];
  va_list args;
  va_start(args, fmt);
  const int n = std::vsnprintf(buf, sizeof(buf), fmt, args);
  va_end(args);
  if (n > 0) {
    const size_t len = (static_cast<size_t>(n) < sizeof(buf)) ? static_cast<size_t>(n) : (sizeof(buf) - 1U);
    replyFn_(replyCtx_, buf, len);
  }
}

void LocalWsOtaManager::scheduleReboot() {
  if (rebootTask_.isValid()) {
    rebootTask_.scheduleAfter(kOtaRebootDelayMs);
  }
}

AsyncState LocalWsOtaManager::rebootTaskThunk(void*) {
#ifdef ESP32
  Serial.flush();
  ESP.restart();
#endif
  return AsyncState::Resolved;
}

bool LocalWsOtaManager::initSha256() {
  freeSha256();
#ifdef ESP32
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)
  (void)psa_crypto_init();
  auto* op = static_cast<psa_hash_operation_t*>(psramPreferMalloc(sizeof(psa_hash_operation_t)));
  if (op == nullptr) {
    return false;
  }
  *op = PSA_HASH_OPERATION_INIT;
  if (psa_hash_setup(op, PSA_ALG_SHA_256) != PSA_SUCCESS) {
    psramFree(op);
    return false;
  }
  shaCtx_ = op;
  hashReady_ = true;
  return true;
#else
  auto* ctx = static_cast<mbedtls_sha256_context*>(psramPreferMalloc(sizeof(mbedtls_sha256_context)));
  if (ctx == nullptr) {
    return false;
  }
  mbedtls_sha256_init(ctx);
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  const int rc = mbedtls_sha256_starts(ctx, 0);
#else
  const int rc = mbedtls_sha256_starts_ret(ctx, 0);
#endif
  if (rc != 0) {
    mbedtls_sha256_free(ctx);
    psramFree(ctx);
    return false;
  }
  shaCtx_ = ctx;
  hashReady_ = true;
  return true;
#endif
#else
  return false;
#endif
}

bool LocalWsOtaManager::updateSha256(const uint8_t* data, size_t len) {
#ifdef ESP32
  if (!hashReady_ || shaCtx_ == nullptr) {
    return false;
  }
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)
  return psa_hash_update(static_cast<psa_hash_operation_t*>(shaCtx_), data, len) == PSA_SUCCESS;
#else
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  return mbedtls_sha256_update(static_cast<mbedtls_sha256_context*>(shaCtx_), data, len) == 0;
#else
  return mbedtls_sha256_update_ret(static_cast<mbedtls_sha256_context*>(shaCtx_), data, len) == 0;
#endif
#endif
#else
  (void)data;
  (void)len;
  return false;
#endif
}

bool LocalWsOtaManager::finishSha256(uint8_t outDigest[32]) {
#ifdef ESP32
  if (!hashReady_ || shaCtx_ == nullptr) {
    return false;
  }
  bool ok = false;
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)
  size_t hashLen = 0U;
  ok = (psa_hash_finish(static_cast<psa_hash_operation_t*>(shaCtx_), outDigest, 32U, &hashLen) == PSA_SUCCESS &&
        hashLen == 32U);
#else
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  ok = (mbedtls_sha256_finish(static_cast<mbedtls_sha256_context*>(shaCtx_), outDigest) == 0);
#else
  ok = (mbedtls_sha256_finish_ret(static_cast<mbedtls_sha256_context*>(shaCtx_), outDigest) == 0);
#endif
#endif
  freeSha256();
  return ok;
#else
  (void)outDigest;
  return false;
#endif
}

void LocalWsOtaManager::freeSha256() noexcept {
#ifdef ESP32
  if (shaCtx_ != nullptr) {
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)
    if (hashReady_) {
      psa_hash_abort(static_cast<psa_hash_operation_t*>(shaCtx_));
    }
#else
    mbedtls_sha256_free(static_cast<mbedtls_sha256_context*>(shaCtx_));
#endif
    psramFree(shaCtx_);
    shaCtx_ = nullptr;
  }
#endif
  hashReady_ = false;
}

} // namespace uniuno
