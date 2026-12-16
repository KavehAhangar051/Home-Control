#pragma once

/**
 * @file XtensaCoreAsm.h
 * @brief Lowest-level Xtensa LX7/LX6 CPU primitives for Achaemenid Optimization Layer.
 *
 * Single source of truth for cycle counters, NSAU bit-scanning, branchless round-robin
 * selection, and 7-stage pipeline-filled reactor waiting. Reused across ExecutorCore,
 * TimerAsm, XtensaPinAsm, and XtensaRuleAsm with zero code duplication and portable
 * non-Xtensa fallbacks for native host unit tests.
 */

#include <cstdint>
#include "Optimization/CompilerTraits.h"

namespace uniuno {
namespace xtensa_asm {

/**
 * @brief Read hardware CPU cycle counter (CCOUNT) in a single Xtensa instruction (~4.16ns @ 240MHz).
 */
FORCE_INLINE uint32_t asm_ccount() {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t ccount;
  asm volatile("rsr %0, ccount" : "=r"(ccount));
  return ccount;
#else
  return 0U;
#endif
}

/**
 * @brief Convert milliseconds to CPU cycles at compile time (wrap-safe up to ~17.8s unsigned @ 240MHz).
 */
constexpr uint32_t ms_to_cycles(uint32_t ms) {
#if defined(F_CPU)
  return ms * (static_cast<uint32_t>(F_CPU) / 1000UL);
#else
  return ms * 240000UL;
#endif
}

/**
 * @brief Convert microseconds to CPU cycles at compile time (safe up to 8.94s signed modular diff @ 240MHz).
 */
constexpr uint32_t us_to_cycles(uint32_t us) {
#if defined(__XTENSA__) || defined(ESP32)
#if defined(F_CPU)
  return us * (static_cast<uint32_t>(F_CPU) / 1000000UL);
#else
  return us * 240UL;
#endif
#else
  return us * 240UL;
#endif
}

/**
 * @brief Single-bit (power-of-2) to bit index (0..31) using Xtensa NSAU (3 cycles, branchless).
 * Non-volatile pure arithmetic so GCC can hoist constants and schedule pipelines optimally.
 * Precondition: single_bit is a non-zero power of two.
 */
FORCE_INLINE uint32_t asm_bit_to_index32(uint32_t single_bit) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t idx;
  uint32_t c31;
  asm("nsau  %[out], %[b]           \n"
      "movi  %[c31], 31             \n"
      "sub   %[out], %[c31], %[out] \n"
      : [out] "=&r"(idx), [c31] "=&r"(c31)
      : [b] "r"(single_bit));
  return idx;
#else
  return static_cast<uint32_t>(__builtin_ctz(single_bit));
#endif
}

/**
 * @brief Hardware trailing-zero count for a non-zero 32-bit mask using Xtensa NSAU (5 cycles).
 * Precondition: val != 0.
 */
FORCE_INLINE uint8_t asm_ctz32(uint32_t val) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t lsb;
  uint32_t clz;
  uint32_t c31;
  asm("neg   %[lsb], %[v]          \n"
      "and   %[lsb], %[v],   %[lsb]\n"
      "nsau  %[clz], %[lsb]        \n"
      "movi  %[c31], 31            \n"
      "sub   %[clz], %[c31], %[clz]\n"
      : [lsb] "=&r"(lsb), [clz] "=&r"(clz), [c31] "=&r"(c31)
      : [v] "r"(val));
  return static_cast<uint8_t>(clz);
#else
  return static_cast<uint8_t>(__builtin_ctz(val));
#endif
}

/**
 * @brief Extract and clear the lowest set bit from a non-zero 32-bit mask, returning its index (0..31)
 *        and outputting the isolated bit in `out_bit`. Pipeline-interleaved (6 cycles, zero branches).
 * Precondition: mask != 0.
 */
FORCE_INLINE uint32_t asm_pop_lsb32_with_bit(uint32_t& mask, uint32_t& out_bit) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t m = mask;
  uint32_t lsb;
  uint32_t clz;
  uint32_t c31;
  asm("neg   %[lsb], %[m]          \n"
      "and   %[lsb], %[m],   %[lsb]\n"
      "nsau  %[clz], %[lsb]        \n"
      "xor   %[m],   %[m],   %[lsb]\n"
      "movi  %[c31], 31            \n"
      "sub   %[clz], %[c31], %[clz]\n"
      : [m] "+&r"(m), [lsb] "=&r"(lsb), [clz] "=&r"(clz), [c31] "=&r"(c31));
  mask = m;
  out_bit = lsb;
  return clz;
#else
  const uint32_t lsb = mask & (~mask + 1U);
  mask ^= lsb;
  out_bit = lsb;
  return static_cast<uint32_t>(__builtin_ctz(lsb));
#endif
}

/**
 * @brief Extract and clear the lowest set bit index from a non-zero 32-bit mask (6 cycles).
 * Precondition: mask != 0.
 */
FORCE_INLINE uint8_t asm_pop_lsb32(uint32_t& mask) {
  uint32_t unused_bit = 0U;
  return static_cast<uint8_t>(asm_pop_lsb32_with_bit(mask, unused_bit));
}

/**
 * @brief Extract and clear the lowest set bit index from a non-zero 16-bit mask (6 cycles).
 * Precondition: mask != 0.
 */
FORCE_INLINE uint8_t asm_pop_lsb16(uint16_t& mask) {
  uint32_t m = static_cast<uint32_t>(mask);
  const uint8_t idx = asm_pop_lsb32(m);
  mask = static_cast<uint16_t>(m);
  return idx;
}

/**
 * @brief O(1) fair round-robin bit selector with single-bit fast path and branchless multi-bit ASM.
 *  - Single-bit dominant path (~99% of reactive wakes): 3-cycle NSAU, zero cursor load/store/shift.
 *  - Multi-bit burst path: branchless `ssl`/`sll`/`moveqz`/`nsau` (zero pipeline flushes).
 * Precondition: mask != 0.
 */
FORCE_INLINE uint32_t asm_pick_rr_bit(uint32_t mask, uint8_t& cursor, uint32_t& out_idx) {
  if (LIKELY((mask & (mask - 1U)) == 0U)) {
    out_idx = asm_bit_to_index32(mask);
    return mask;
  }
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t upper;
  uint32_t pick_from;
  uint32_t lsb;
  uint32_t clz;
  uint32_t c31;
  const uint32_t cur = static_cast<uint32_t>(cursor);
  asm("ssl    %[cur]                \n"
      "movi   %[up],  -1            \n" // Fills SAR write-to-use slot before sll
      "sll    %[up],  %[up]         \n"
      "and    %[up],  %[m],   %[up] \n"
      "mov    %[pf],  %[up]         \n"
      "moveqz %[pf],  %[m],   %[up] \n" // Branchless wrap: pick_from = (upper != 0) ? upper : mask
      "neg    %[lsb], %[pf]         \n"
      "and    %[lsb], %[pf],  %[lsb]\n"
      "nsau   %[clz], %[lsb]        \n"
      "movi   %[c31], 31            \n"
      "sub    %[clz], %[c31], %[clz]\n"
      : [up] "=&r"(upper), [pf] "=&r"(pick_from), [lsb] "=&r"(lsb), [clz] "=&r"(clz), [c31] "=&r"(c31)
      : [m] "r"(mask), [cur] "r"(cur));
  out_idx = clz;
  cursor = static_cast<uint8_t>((clz + 1U) & 31U);
  return lsb;
#else
  const uint32_t upper = mask & (0xFFFFFFFFUL << cursor);
  uint32_t pick_from = (upper != 0U) ? upper : mask;
  uint32_t bit = 0U;
  out_idx = asm_pop_lsb32_with_bit(pick_from, bit);
  cursor = static_cast<uint8_t>((out_idx + 1U) & 31U);
  return bit;
#endif
}

/**
 * @brief Pipeline-filled Xtensa LX7/LX6 idle reactor spin gate.
 *
 * Spins in a 5-instruction register-resident loop until EITHER:
 *  - `*ready_ptr != 0` (cross-core / ISR event arrived -> returns non-zero mask in ~20ns), OR
 *  - `int32_t(CCOUNT - stop_cycle) >= 0` (merged slice/deadline/spin gate reached -> returns 0).
 *
 * Pipeline schedule (ESP32-S3 7-stage LX7):
 *  - `rsr ccount` + `sub` execute inside the 2-cycle L32I load-use shadow of `l32i ready`,
 *    eliminating RAW stalls, redundant `rsr ccount`, and redundant DRAM deadline loads.
 *
 * Precondition: `stop_cycle` is within signed 32-bit half-range (< 2^31 cycles, ~8.94s @ 240MHz).
 */
FORCE_INLINE uint32_t asm_reactor_spin_gate(const volatile uint32_t* ready_ptr, uint32_t stop_cycle,
                                            uint32_t& out_now_cycle) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t ready;
  uint32_t now;
  uint32_t diff;
  asm volatile("1:                              \n"
               "l32i   %[rdy],  %[ptr], 0       \n"
               "rsr    %[now],  ccount          \n"
               "sub    %[diff], %[now], %[stop] \n"
               "bnez   %[rdy],  2f              \n"
               "bltz   %[diff], 1b              \n"
               "2:                              \n"
               : [rdy] "=&r"(ready), [now] "=&r"(now), [diff] "=&r"(diff)
               : [ptr] "r"(ready_ptr), [stop] "r"(stop_cycle)
               : "memory");
  out_now_cycle = now;
  return ready;
#else
  (void)stop_cycle;
  out_now_cycle = 0U;
  return *ready_ptr;
#endif
}

} // namespace xtensa_asm
} // namespace uniuno
