/**
 * @file NetworkAsm.h
 * @brief Low-level Xtensa LX6/LX7 hardware primitives for NetworkCore & WebSocket/TLS/UDP hot paths.
 *
 * 5-Pillar Primitives:
 *  - fast_millis(): Division-free FreeRTOS 1000 Hz tick timestamp (avoids 64-bit __udivdi3).
 *  - asm_min() / asm_min_u32(): 1-cycle Xtensa hardware `minu` instruction.
 *  - asm_ctz32(): Hardware trailing-zero bit scan for lock-free/spinlock pool slot bitmasks.
 *  - asm_in_range(): Single unsigned comparison (`(ptr - base) < span`) for pool membership.
 *  - fastCopySmallOrAligned(): Inline 1..4B copies + Xtensa `loopnez` dual-word `l32i/s32i` bursts.
 *  - isFatalSocketErrno(): Branchless 256-bit compile-time bitmask for socket disconnect detection.
 *  - timeoutMsToTimeval(): Single-divide / reciprocal millisecond -> struct timeval conversion.
 *  - fastByteSwap32(): Hardware/builtin 32-bit byte swap.
 *  - formatMacHex(): Zero-snprintf 18-byte uppercase MAC address formatter via LUT.
 *  - asm_strlen(): 4-byte aligned Mycroft word-wise string length scanner.
 */

#pragma once

#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <errno.h>
#include <sys/time.h>
#ifdef ESP32
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <esp_attr.h>
#endif
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaMemAsm.h>

// ESP32-S3 has generous IRAM; place only ultra-hot out-of-line NetworkCore task paths in IRAM on S3
// to eliminate Flash XIP I-cache misses during TCP/UDP/HTTP/WS bursts, while preserving ESP32 LX6 IRAM.
#ifndef NETWORKCORE_S3_IRAM
#if defined(CONFIG_IDF_TARGET_ESP32S3) && defined(IRAM_ATTR)
#define NETWORKCORE_S3_IRAM IRAM_ATTR
#else
#define NETWORKCORE_S3_IRAM
#endif
#endif

namespace network_asm {

namespace detail {
constexpr uint32_t errnoMaskWord(uint32_t code, uint8_t wordIdx) {
  return (code < 256U && (code >> 5) == wordIdx) ? (1UL << (code & 31U)) : 0UL;
}

constexpr uint32_t buildFatalErrnoWord(uint8_t wordIdx) {
  return errnoMaskWord(ENOTCONN, wordIdx) | errnoMaskWord(EPIPE, wordIdx) | errnoMaskWord(ECONNRESET, wordIdx) |
         errnoMaskWord(ECONNREFUSED, wordIdx) | errnoMaskWord(ECONNABORTED, wordIdx);
}
} // namespace detail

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
 * @brief Fast trailing-zero bit count for non-zero 32-bit pool bitmasks.
 */
FORCE_INLINE uint32_t asm_ctz32(uint32_t mask) {
  return static_cast<uint32_t>(__builtin_ctz(mask));
}

/**
 * @brief Single unsigned comparison range test: returns true iff base <= ptr < base + spanBytes.
 * Compiles to a single `sub` + `bltu` instead of two dependent branches.
 */
FORCE_INLINE bool asm_in_range(uintptr_t ptr, uintptr_t base, size_t spanBytes) {
  return static_cast<size_t>(ptr - base) < spanBytes;
}

/**
 * @brief Fast 4-byte aligned string length scanner (handles nullptr safely).
 */
FORCE_INLINE size_t asm_strlen(const char* str) {
  return uniuno::xtensa_asm::asm_strlen(str);
}

/**
 * @brief Fast 32-bit endianness swap via compiler builtin.
 */
FORCE_INLINE uint32_t fastByteSwap32(uint32_t value) {
  return __builtin_bswap32(value);
}

/**
 * @brief Branchless uppercase MAC formatter ("AA:BB:CC:DD:EE:FF\0"), eliminates snprintf overhead.
 */
FORCE_INLINE void formatMacHex(const uint8_t mac[6], char out[18]) {
  static constexpr char kHex[] = "0123456789ABCDEF";
  char* p = out;
  for (uint32_t i = 0U; i < 6U; ++i) {
    const uint8_t b = mac[i];
    *p++ = kHex[b >> 4];
    *p++ = kHex[b & 0x0FU];
    *p++ = (i < 5U) ? ':' : '\0';
  }
}

/**
 * @brief Branchless classification of fatal disconnect socket errnos.
 * Fast-paths EWOULDBLOCK/EAGAIN/ENOENT (99.9% of idle loop() polls), then
 * tests fatal disconnect errnos via a compile-time 256-bit bitmask.
 *
 * @param err POSIX/LwIP errno value after recv(MSG_DONTWAIT | MSG_PEEK)
 * @return true if the TCP socket is disconnected, false if still alive
 */
FORCE_INLINE bool isFatalSocketErrno(int err) {
  if (LIKELY(err == EWOULDBLOCK || err == EAGAIN || err == ENOENT)) {
    return false;
  }
  const uint32_t uerr = static_cast<uint32_t>(err);
  if (UNLIKELY(uerr >= 256U)) {
    return false;
  }
  static constexpr uint32_t kFatalMask[8] = {detail::buildFatalErrnoWord(0), detail::buildFatalErrnoWord(1),
                                             detail::buildFatalErrnoWord(2), detail::buildFatalErrnoWord(3),
                                             detail::buildFatalErrnoWord(4), detail::buildFatalErrnoWord(5),
                                             detail::buildFatalErrnoWord(6), detail::buildFatalErrnoWord(7)};
  return ((kFatalMask[uerr >> 5] >> (uerr & 31U)) & 1UL) != 0U;
}

/**
 * @brief High-speed RX/TX buffer copy optimized for WebSocket/HTTP/DNS headers & payload chunks.
 * Avoids call8 memcpy overhead on 1..4-byte header & masking-key reads, and uses
 * Xtensa loopnez dual-word l32i/s32i for word-aligned bulk transfers.
 *
 * @param dst Destination user buffer
 * @param src Source RX/TX ring/slab pointer
 * @param len Byte count to copy
 */
FORCE_INLINE void fastCopySmallOrAligned(uint8_t* __restrict__ dst, const uint8_t* __restrict__ src, size_t len) {
  if (len <= 4U) {
    if (len == 1U) {
      dst[0] = src[0];
      return;
    }
    if (len == 2U) {
      dst[0] = src[0];
      dst[1] = src[1];
      return;
    }
    if (len == 4U) {
      dst[0] = src[0];
      dst[1] = src[1];
      dst[2] = src[2];
      dst[3] = src[3];
      return;
    }
    if (len == 3U) {
      dst[0] = src[0];
      dst[1] = src[1];
      dst[2] = src[2];
    }
    return;
  }
  if (len >= 8U && (((reinterpret_cast<uintptr_t>(dst) | reinterpret_cast<uintptr_t>(src)) & 3U) == 0U)) {
    const uint32_t words = static_cast<uint32_t>(len >> 2);
    uniuno::xtensa_asm::asm_copy_words(reinterpret_cast<uint32_t*>(dst), reinterpret_cast<const uint32_t*>(src), words);
    const size_t copied = static_cast<size_t>(words) << 2;
    const size_t tail = len & 3U;
    if (tail != 0U) {
      dst[copied] = src[copied];
      if (tail >= 2U) {
        dst[copied + 1U] = src[copied + 1U];
        if (tail == 3U) {
          dst[copied + 2U] = src[copied + 2U];
        }
      }
    }
    return;
  }
  memcpy(dst, src, len);
}

/**
 * @brief Convert millisecond timeout into struct timeval with a single division/reciprocal.
 */
FORCE_INLINE void timeoutMsToTimeval(uint32_t timeoutMs, struct timeval& tv) {
  const uint32_t sec = timeoutMs / 1000U;
  const uint32_t remMs = timeoutMs - (sec * 1000U);
  tv.tv_sec = static_cast<time_t>(sec);
  tv.tv_usec = static_cast<suseconds_t>(remMs * 1000U);
}

} // namespace network_asm
