/**
 * @file AsyncTcpAsm.h
 * @brief Low-level Xtensa LX6/LX7 assembly and pipeline micro-optimizations for AsyncTCP.
 * @author uniuno
 *
 * PURPOSE: Accelerate AsyncTCP hot-paths using Xtensa hardware instructions.
 * BENEFITS:
 *   - Single-cycle unsigned hardware minu (eliminates 2-instruction signed sub+movltz & overflow edge cases).
 *   - Single-cycle unsigned clamping for 16-bit TCP window chunks.
 *   - Single-cycle pointer bounds validation and division-free millisecond timestamps.
 */

#pragma once

#include <cstddef>
#include <cstdint>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "Optimization/CompilerTraits.h"
#include "Optimization/XtensaMemAsm.h"

namespace uniuno {
namespace asynctcp_asm {

/**
 * @brief Division-free millisecond timestamp for ESP32 FreeRTOS (1000 Hz tick).
 * @return uint32_t Current uptime in milliseconds.
 * @note Avoids 64-bit software division (__udivdi3 in millis()) inside packet hot paths.
 */
FORCE_INLINE uint32_t fast_millis() {
#if defined(CONFIG_FREERTOS_HZ) && (CONFIG_FREERTOS_HZ == 1000)
  return static_cast<uint32_t>(xTaskGetTickCount());
#elif defined(portTICK_PERIOD_MS)
  return static_cast<uint32_t>(xTaskGetTickCount() * portTICK_PERIOD_MS);
#else
  return 0U;
#endif
}

/**
 * @brief Fast 4-byte aligned string length scanner for AsyncClient::write(const char*).
 * @param str Null-terminated C-string.
 * @return size_t Number of characters before null terminator.
 */
FORCE_INLINE size_t asm_strlen(const char* str) {
  return uniuno::xtensa_asm::asm_strlen(str);
}

/**
 * @brief Single-cycle branchless unsigned minimum using Xtensa hardware `minu`.
 *
 * @param a First unsigned value (e.g. available TCP window space).
 * @param b Second unsigned value (e.g. payload length).
 * @return size_t Minimum of a and b across the full 32-bit unsigned domain.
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
 * @brief Clamps a 32-bit byte count to LwIP's 16-bit tcp_recved chunk limit (0xFFFF) in 1 cycle.
 */
FORCE_INLINE uint16_t asm_clamp_u16(uint32_t v) {
  return static_cast<uint16_t>(asm_min_u32(v, 0xFFFFU));
}

/**
 * @brief Fast single-check pointer range verification.
 *
 * @param ptr Pointer to test.
 * @param base Base address of memory block.
 * @param total_bytes Total size of block in bytes.
 * @return true if ptr lies inside [base, base + total_bytes), false otherwise.
 */
FORCE_INLINE bool asm_in_range(const void* ptr, const void* base, size_t total_bytes) {
  const uintptr_t offset = reinterpret_cast<uintptr_t>(ptr) - reinterpret_cast<uintptr_t>(base);
  return LIKELY(offset < total_bytes);
}

} // namespace asynctcp_asm
} // namespace uniuno
