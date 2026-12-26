/**
 * @file WiFiAsm.h
 * @brief Low-level Xtensa LX6/LX7 hardware-aligned bitwise & zero-branch primitives for WiFi.
 *
 * 5-Pillar Primitives:
 *  - fast_millis(): Division-free FreeRTOS 1000 Hz tick timestamp (eliminates 64-bit __udivdi3).
 *  - asm_min() / asm_min_u32(): Single-cycle Xtensa hardware `minu` instruction.
 *  - asm_strlen() / boundedStrLen(): Fast word-wise & bounded SSID/PSK length helpers.
 *  - copyWifiField(): Safe bounded copy for non-null-terminated 32B SSID / 64B PSK fields.
 *  - formatMacStr(): Zero-snprintf 18-byte uppercase MAC/BSSID formatter via LUT.
 *  - macEqual(): Branchless 6-byte MAC/BSSID equality check.
 *  - isReconnectableReason(): Compile-time 256-bit bitmask replacing 21-case switch tree.
 *  - subnetCidr32(): Single-intrinsic 32-bit IPv4 CIDR prefix length.
 *  - WIFI_S3_IRAM: Selective ESP32-S3 IRAM placement for ultra-hot polling/event paths.
 */

#pragma once

#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <esp_wifi_types.h>
#ifdef ESP32
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <esp_attr.h>
#endif
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaMemAsm.h>

#ifndef WIFI_S3_IRAM
#if defined(CONFIG_IDF_TARGET_ESP32S3) && defined(IRAM_ATTR)
#define WIFI_S3_IRAM IRAM_ATTR
#else
#define WIFI_S3_IRAM
#endif
#endif

namespace wifi_asm {

/**
 * @brief Division-free millisecond timestamp using FreeRTOS 1000 Hz tick count.
 */
FORCE_INLINE uint32_t fast_millis() {
#if defined(ESP32) && defined(CONFIG_FREERTOS_HZ) && (CONFIG_FREERTOS_HZ == 1000)
  return static_cast<uint32_t>(xTaskGetTickCount());
#elif defined(ESP32) && defined(portTICK_PERIOD_MS)
  return static_cast<uint32_t>(xTaskGetTickCount() * portTICK_PERIOD_MS);
#else
  return 0U;
#endif
}

/**
 * @brief Single-cycle branchless unsigned minimum using Xtensa hardware `minu`.
 */
FORCE_INLINE size_t asm_min(size_t a, size_t b) {
#if defined(__XTENSA__) && (!defined(XCHAL_HAVE_MINMAX) || XCHAL_HAVE_MINMAX)
  size_t res;
  asm("minu %[res], %[a], %[b]" : [res] "=r"(res) : [a] "r"(a), [b] "r"(b));
  return res;
#else
  return (a < b) ? a : b;
#endif
}

/**
 * @brief Single-cycle branchless unsigned 32-bit minimum using Xtensa hardware `minu`.
 */
FORCE_INLINE uint32_t asm_min_u32(uint32_t a, uint32_t b) {
#if defined(__XTENSA__) && (!defined(XCHAL_HAVE_MINMAX) || XCHAL_HAVE_MINMAX)
  uint32_t res;
  asm("minu %[res], %[a], %[b]" : [res] "=r"(res) : [a] "r"(a), [b] "r"(b));
  return res;
#else
  return (a < b) ? a : b;
#endif
}

/**
 * @brief Fast 4-byte aligned string length scanner (handles nullptr safely).
 */
FORCE_INLINE size_t asm_strlen(const char* str) {
  return uniuno::xtensa_asm::asm_strlen(str);
}

/**
 * @brief Safe bounded string length for fixed-size Wi-Fi buffers (32-byte SSID, 64-byte PSK)
 *        which may legally omit a trailing NUL byte when filled to capacity.
 */
FORCE_INLINE size_t boundedStrLen(const char* str, size_t maxLen) {
  if (UNLIKELY(str == nullptr || maxLen == 0U)) {
    return 0U;
  }
  const void* nul = memchr(str, '\0', maxLen);
  return nul ? static_cast<size_t>(static_cast<const char*>(nul) - str) : maxLen;
}

/**
 * @brief Copies up to dstLen bytes from a C-string into a fixed Wi-Fi config field
 *        (writes trailing NUL when srcLen < dstLen, matches ESP-IDF wifi_config_t contract).
 * @return Number of bytes written (including NUL if written).
 */
FORCE_INLINE size_t copyWifiField(char* dst, const char* src, size_t dstLen) {
  if (UNLIKELY(!dst || !src || dstLen == 0U)) {
    return 0U;
  }
  const size_t srcLen = asm_strlen(src);
  const size_t toCopy = (srcLen >= dstLen) ? dstLen : (srcLen + 1U);
  memcpy(dst, src, toCopy);
  return toCopy;
}

/**
 * @brief Fast zero-printf 6-byte MAC address formatter ("AA:BB:CC:DD:EE:FF").
 * Eliminates stdio snprintf overhead and Flash format-string bloat.
 *
 * @param mac Pointer to 6-byte MAC/BSSID array
 * @param out Output buffer (must be at least 18 bytes)
 * @return Pointer to out buffer
 */
FORCE_INLINE char* formatMacStr(const uint8_t mac[6], char out[18]) {
  static constexpr char kHex[] = "0123456789ABCDEF";
  char* dst = out;
  for (uint32_t i = 0U; i < 6U; ++i) {
    const uint8_t b = mac[i];
    *dst++ = kHex[b >> 4];
    *dst++ = kHex[b & 0x0FU];
    *dst++ = (i < 5U) ? ':' : '\0';
  }
  return out;
}

/**
 * @brief Branchless 6-byte MAC/BSSID equality test.
 * Avoids generic memcmp function-call overhead on short 6-byte addresses.
 */
FORCE_INLINE bool macEqual(const uint8_t* a, const uint8_t* b) {
  const uint8_t diff = static_cast<uint8_t>((a[0] ^ b[0]) | (a[1] ^ b[1]) | (a[2] ^ b[2]) | (a[3] ^ b[3]) |
                                            (a[4] ^ b[4]) | (a[5] ^ b[5]));
  return diff == 0U;
}

namespace detail {
constexpr uint32_t reasonMaskWord(uint8_t r, uint8_t wordIdx) {
  return ((r >> 5) == wordIdx) ? (1UL << (r & 31U)) : 0UL;
}

constexpr uint32_t buildReconnectWord(uint8_t wordIdx) {
#if defined(ESP_IDF_VERSION) && ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)
  constexpr uint8_t kAssocExpire = WIFI_REASON_DISASSOC_DUE_TO_INACTIVITY;
  constexpr uint8_t kNotAuthed = WIFI_REASON_CLASS2_FRAME_FROM_NONAUTH_STA;
  constexpr uint8_t kNotAssoced = WIFI_REASON_CLASS3_FRAME_FROM_NONASSOC_STA;
#else
  constexpr uint8_t kAssocExpire = WIFI_REASON_ASSOC_EXPIRE;
  constexpr uint8_t kNotAuthed = WIFI_REASON_NOT_AUTHED;
  constexpr uint8_t kNotAssoced = WIFI_REASON_NOT_ASSOCED;
#endif
  return reasonMaskWord(WIFI_REASON_UNSPECIFIED, wordIdx) | reasonMaskWord(WIFI_REASON_AUTH_EXPIRE, wordIdx) |
         reasonMaskWord(WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT, wordIdx) |
         reasonMaskWord(WIFI_REASON_GROUP_KEY_UPDATE_TIMEOUT, wordIdx) |
         reasonMaskWord(WIFI_REASON_802_1X_AUTH_FAILED, wordIdx) |
         reasonMaskWord(WIFI_REASON_HANDSHAKE_TIMEOUT, wordIdx) | reasonMaskWord(WIFI_REASON_AUTH_LEAVE, wordIdx) |
         reasonMaskWord(kAssocExpire, wordIdx) | reasonMaskWord(WIFI_REASON_ASSOC_TOOMANY, wordIdx) |
         reasonMaskWord(kNotAuthed, wordIdx) | reasonMaskWord(kNotAssoced, wordIdx) |
         reasonMaskWord(WIFI_REASON_ASSOC_NOT_AUTHED, wordIdx) | reasonMaskWord(WIFI_REASON_MIC_FAILURE, wordIdx) |
         reasonMaskWord(WIFI_REASON_IE_IN_4WAY_DIFFERS, wordIdx) | reasonMaskWord(WIFI_REASON_INVALID_PMKID, wordIdx) |
         reasonMaskWord(WIFI_REASON_BEACON_TIMEOUT, wordIdx) | reasonMaskWord(WIFI_REASON_NO_AP_FOUND, wordIdx) |
         reasonMaskWord(WIFI_REASON_ASSOC_FAIL, wordIdx) | reasonMaskWord(WIFI_REASON_CONNECTION_FAIL, wordIdx) |
         reasonMaskWord(WIFI_REASON_AP_TSF_RESET, wordIdx) | reasonMaskWord(WIFI_REASON_ROAMING, wordIdx);
}
} // namespace detail

/**
 * @brief Branchless O(1) lookup for Wi-Fi disconnect reasons eligible for auto-reconnect.
 * Compiles to compact Xtensa bit extraction (extui + l32i + srl) replacing a 21-case switch tree.
 */
FORCE_INLINE bool isReconnectableReason(uint8_t reason) {
  static constexpr uint32_t kReconnectMask[8] = {detail::buildReconnectWord(0), detail::buildReconnectWord(1),
                                                 detail::buildReconnectWord(2), detail::buildReconnectWord(3),
                                                 detail::buildReconnectWord(4), detail::buildReconnectWord(5),
                                                 detail::buildReconnectWord(6), detail::buildReconnectWord(7)};
  return ((kReconnectMask[reason >> 5] >> (reason & 31U)) & 1UL) != 0U;
}

/**
 * @brief Zero-branch 32-bit IPv4 subnet CIDR calculation via hardware/intrinsic popcount.
 */
FORCE_INLINE uint8_t subnetCidr32(uint32_t subnetMask32) {
  return static_cast<uint8_t>(__builtin_popcount(subnetMask32));
}

} // namespace wifi_asm
