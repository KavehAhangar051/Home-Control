#pragma once

#include <cstdint>
#include "Optimization/CompilerTraits.h"

namespace uniuno {
namespace xtensa_asm {

/**
 * @brief Single-bank GPIO edge detector (2 CPU cycles on Xtensa LX6/LX7).
 * Used when digital inputs are registered on only one GPIO bank (0..31 or 32..48),
 * eliminating an unnecessary ~20-cycle APB bus read of the unused GPIO bank every loop() tick.
 */
FORCE_INLINE bool asm_poll_gpio_bank1(uint32_t in0, uint32_t last0, uint32_t mask0, uint32_t& outDiff0) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t diff0;
  asm volatile("xor  %[d0], %[in0], %[last0] \n"
               "and  %[d0], %[d0],  %[mask0] \n"
               : [d0] "=&r"(diff0)
               : [in0] "r"(in0), [last0] "r"(last0), [mask0] "r"(mask0));
  outDiff0 = diff0;
  return diff0 != 0U;
#else
  outDiff0 = (in0 ^ last0) & mask0;
  return outDiff0 != 0U;
#endif
}

/**
 * @brief Pipeline-interleaved dual-bank GPIO edge detector (5 CPU cycles on Xtensa LX6/LX7).
 */
FORCE_INLINE bool asm_poll_gpio_banks2(uint32_t in0, uint32_t last0, uint32_t mask0, uint32_t in1, uint32_t last1,
                                       uint32_t mask1, uint32_t& outDiff0, uint32_t& outDiff1) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t diff0;
  uint32_t diff1;
  uint32_t any;
  asm volatile("xor  %[d0],  %[in0], %[last0] \n"
               "xor  %[d1],  %[in1], %[last1] \n"
               "and  %[d0],  %[d0],  %[mask0] \n"
               "and  %[d1],  %[d1],  %[mask1] \n"
               "or   %[any], %[d0],  %[d1]    \n"
               : [d0] "=&r"(diff0), [d1] "=&r"(diff1), [any] "=&r"(any)
               : [in0] "r"(in0), [last0] "r"(last0), [mask0] "r"(mask0), [in1] "r"(in1), [last1] "r"(last1),
                 [mask1] "r"(mask1));
  outDiff0 = diff0;
  outDiff1 = diff1;
  return any != 0U;
#else
  outDiff0 = (in0 ^ last0) & mask0;
  outDiff1 = (in1 ^ last1) & mask1;
  return (outDiff0 | outDiff1) != 0U;
#endif
}

/**
 * @brief Extract lowest set bit index from a non-zero 32-bit mask and clear that bit.
 * Pipeline-interleaved Xtensa LX7/LX6 assembly using `nsau` (~6 CPU cycles, zero branches).
 * Precondition: mask != 0.
 */
FORCE_INLINE uint8_t asm_pop_lsb32(uint32_t& mask) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t m = mask;
  uint32_t lsb;
  uint32_t clz;
  uint32_t c31;
  asm volatile("neg   %[lsb], %[m]          \n"
               "and   %[lsb], %[m],   %[lsb]\n"
               "nsau  %[clz], %[lsb]        \n"
               "xor   %[m],   %[m],   %[lsb]\n"
               "movi  %[c31], 31            \n"
               "sub   %[clz], %[c31], %[clz]\n"
               : [m] "+&r"(m), [lsb] "=&r"(lsb), [clz] "=&r"(clz), [c31] "=&r"(c31));
  mask = m;
  return static_cast<uint8_t>(clz);
#else
  const uint8_t idx = static_cast<uint8_t>(__builtin_ctz(mask));
  mask &= (mask - 1U);
  return idx;
#endif
}

/**
 * @brief Hardware trailing-zero count for a non-zero 32-bit mask using Xtensa `nsau`.
 * Precondition: val != 0.
 */
FORCE_INLINE uint8_t asm_ctz32(uint32_t val) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t lsb;
  uint32_t clz;
  uint32_t c31;
  asm volatile("neg   %[lsb], %[v]          \n"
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
 * @brief Hardware trailing-zero count for a non-zero 64-bit mask without libgcc `__ctzdi2` calls.
 * Precondition: val != 0.
 */
FORCE_INLINE uint8_t asm_ctz64(uint64_t val) {
#if defined(__XTENSA__) || defined(ESP32)
  const uint32_t lo = static_cast<uint32_t>(val);
  if (LIKELY(lo != 0U)) {
    return asm_ctz32(lo);
  }
  return static_cast<uint8_t>(32U + asm_ctz32(static_cast<uint32_t>(val >> 32)));
#else
  return static_cast<uint8_t>(__builtin_ctzll(val));
#endif
}

/**
 * @brief Extract and clear the lowest set bit from a non-zero 64-bit active-slot mask.
 * Enables O(active_pins) iteration across MAX_PINS (48) without libgcc 64-bit helper calls.
 * Precondition: mask != 0.
 */
FORCE_INLINE uint8_t asm_pop_lsb64(uint64_t& mask) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t lo = static_cast<uint32_t>(mask);
  if (LIKELY(lo != 0U)) {
    const uint8_t bit = asm_pop_lsb32(lo);
    mask = (mask & 0xFFFFFFFF00000000ULL) | static_cast<uint64_t>(lo);
    return bit;
  }
  uint32_t hi = static_cast<uint32_t>(mask >> 32);
  const uint8_t bit = asm_pop_lsb32(hi);
  mask = static_cast<uint64_t>(hi) << 32;
  return static_cast<uint8_t>(32U + bit);
#else
  const uint8_t idx = static_cast<uint8_t>(__builtin_ctzll(mask));
  mask &= (mask - 1ULL);
  return idx;
#endif
}

/**
 * @brief Branchless inline SWAR 32-bit population count (zero Flash libgcc calls).
 */
FORCE_INLINE uint8_t asm_popcount32(uint32_t x) {
  x -= (x >> 1) & 0x55555555U;
  x = (x & 0x33333333U) + ((x >> 2) & 0x33333333U);
  return static_cast<uint8_t>((((x + (x >> 4)) & 0x0F0F0F0FU) * 0x01010101U) >> 24);
}

/**
 * @brief Branchless inline 64-bit population count without libgcc `__popcountdi2` call overhead.
 */
FORCE_INLINE uint8_t asm_popcount64(uint64_t x) {
#if defined(__XTENSA__) || defined(ESP32)
  return static_cast<uint8_t>(asm_popcount32(static_cast<uint32_t>(x)) +
                              asm_popcount32(static_cast<uint32_t>(x >> 32)));
#else
  return static_cast<uint8_t>(__builtin_popcountll(x));
#endif
}

/**
 * @brief Branchless Xtensa shadow-bitmap single-bit update (set if state==true, clear otherwise).
 * Eliminates branch misprediction and redundant load/store memory-clobber barriers on GPIO edges.
 * Precondition: bitIdx < 32.
 */
FORCE_INLINE void asm_update_shadow_bit(uint32_t& shadow, uint32_t bitIdx, bool state) {
#if defined(__XTENSA__) || defined(ESP32)
  const uint32_t val = shadow;
  const uint32_t st = state ? 1U : 0U;
  uint32_t bitMask;
  uint32_t setVal;
  uint32_t clrVal;
  asm volatile("movi   %[bm], 1               \n"
               "ssl    %[idx]                 \n"
               "sll    %[bm], %[bm]           \n"
               "or     %[sv], %[v],  %[bm]    \n"
               "movi   %[cv], -1              \n"
               "xor    %[bm], %[bm], %[cv]    \n"
               "and    %[cv], %[v],  %[bm]    \n"
               "movnez %[cv], %[sv], %[st]    \n"
               : [bm] "=&r"(bitMask), [sv] "=&r"(setVal), [cv] "=&r"(clrVal)
               : [v] "r"(val), [idx] "r"(bitIdx), [st] "r"(st));
  shadow = clrVal;
#else
  const uint32_t bitMask = 1UL << bitIdx;
  shadow = state ? (shadow | bitMask) : (shadow & ~bitMask);
#endif
}

/**
 * @brief Pipeline-interleaved Xtensa DJB2 string hash (zero function calls, pure registers).
 */
FORCE_INLINE uint32_t asm_djb2_hash(const char* str) {
  uint32_t h = 5381U;
  if (UNLIKELY(str == nullptr)) {
    return h;
  }
#if defined(__XTENSA__) || defined(ESP32)
  const char* p = str;
  uint32_t ch;
  uint32_t h32;
  asm volatile("l8ui   %[c],   %[p], 0       \n"
               "beqz   %[c],   2f            \n"
               "1:                           \n"
               "slli   %[h32], %[h], 5       \n"
               "addi   %[p],   %[p], 1       \n"
               "add    %[h],   %[h32], %[h]  \n"
               "add    %[h],   %[h],   %[c]  \n"
               "l8ui   %[c],   %[p], 0       \n"
               "bnez   %[c],   1b            \n"
               "2:                           \n"
               : [h] "+&r"(h), [p] "+&r"(p), [c] "=&r"(ch), [h32] "=&r"(h32)
               :
               : "memory");
  return h;
#else
  const char* s = str;
  while (*s != '\0') {
    h = ((h << 5) + h) + static_cast<uint8_t>(*s++);
  }
  return h;
#endif
}

/**
 * @brief O(1) LUT mapping from standardized holdTime (-1, 0, 3, 5, 10) to PinInputState slot [0..4].
 * Replaces a 6-way switch cascade with a single unsigned bounds check + single byte load.
 */
FORCE_INLINE int8_t asm_hold_to_slot(int8_t holdTime) {
  static constexpr int8_t kHoldToSlotLut[12] = {1, 0, -1, -1, 2, -1, 3, -1, -1, -1, -1, 4};
  const uint32_t idx = static_cast<uint32_t>(static_cast<int32_t>(holdTime) + 1);
  return LIKELY(idx < 12U) ? kHoldToSlotLut[idx] : static_cast<int8_t>(-1);
}

} // namespace xtensa_asm
} // namespace uniuno
