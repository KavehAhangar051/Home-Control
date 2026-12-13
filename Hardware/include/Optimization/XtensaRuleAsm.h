#pragma once

#include <cstdint>
#include "Optimization/CompilerTraits.h"
#include "Optimization/XtensaAnalogAsm.h"

namespace uniuno {
namespace xtensa_asm {

/**
 * @brief Compact 8-byte cache-line-friendly bounds record for precompiled analog ranges.
 * Six ranges occupy 48 bytes (2 ESP32-S3 32-byte cache lines) instead of ~1,656 bytes
 * across 52 cache lines of raw AnalogRangeRule structs.
 */
struct alignas(8) RangeBoundsHot {
  uint16_t minVal;
  uint16_t maxVal;
  uint16_t exitMin;
  uint16_t exitMax;
};

/**
 * @brief Extract the lowest set bit index from a non-zero 16-bit mask and clear that bit.
 *
 * Pipeline-interleaved Xtensa LX7/LX6 assembly:
 * - Uses `neg` + `and` to isolate LSB, `nsau` (count leading zeros) for hardware bit scan,
 *   and interleaves `xor` between `nsau` and `sub` to fill the 5-stage pipeline slot.
 * - Precondition: mask != 0.
 * - Speed: ~6 CPU cycles, zero branches.
 */
FORCE_INLINE uint8_t asm_pop_lsb16(uint16_t& mask) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t m = static_cast<uint32_t>(mask);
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
  mask = static_cast<uint16_t>(m);
  return static_cast<uint8_t>(clz);
#else
  const uint8_t idx = static_cast<uint8_t>(__builtin_ctz(static_cast<unsigned int>(mask)));
  mask = static_cast<uint16_t>(mask & static_cast<uint16_t>(mask - 1U));
  return idx;
#endif
}

/**
 * @brief Branchless, zero-memory-access hold duration bracket classifier.
 * Maps durationSec -> standardized brackets:
 *   0..1s -> 0, 2..3s -> 3, 4..6s -> 5, >=7s -> 10.
 *
 * Uses Xtensa `minu` + `addi` + `movgez`: 10 CPU cycles, zero branches, zero D-Cache access.
 */
FORCE_INLINE int8_t asm_hold_bracket(unsigned long durationSec) {
#if defined(__XTENSA__) || defined(ESP32)
  uint32_t d = static_cast<uint32_t>(durationSec);
  uint32_t res;
  int32_t t0;
  uint32_t t1;
  asm volatile("movi   %[t1],  10               \n"
               "minu   %[d],   %[d],   %[t1]    \n"
               "movi   %[res], 0                \n"
               "addi   %[t0],  %[d],   -2       \n"
               "movi   %[t1],  3                \n"
               "movgez %[res], %[t1],  %[t0]    \n"
               "addi   %[t0],  %[d],   -4       \n"
               "movi   %[t1],  5                \n"
               "movgez %[res], %[t1],  %[t0]    \n"
               "addi   %[t0],  %[d],   -7       \n"
               "movi   %[t1],  10               \n"
               "movgez %[res], %[t1],  %[t0]    \n"
               : [d] "+&r"(d), [res] "=&r"(res), [t0] "=&r"(t0), [t1] "=&r"(t1));
  return static_cast<int8_t>(res);
#else
  static const uint8_t kHoldBracketLut[11] = {0, 0, 3, 3, 5, 5, 5, 10, 10, 10, 10};
  return static_cast<int8_t>((durationSec < 11UL) ? kHoldBracketLut[durationSec] : 10U);
#endif
}

/**
 * @brief Branchless closed-interval check `min(a, b) <= current <= max(a, b)`.
 * Uses Xtensa `min`/`max`/`sub`/`or`/`extui` — 6 CPU cycles, zero branches.
 */
FORCE_INLINE bool asm_in_unordered_range_u16(uint16_t current, uint16_t boundA, uint16_t boundB) {
#if defined(__XTENSA__) || defined(ESP32)
  int32_t lo;
  int32_t hi;
  int32_t t1;
  int32_t t2;
  const int32_t c32 = static_cast<int32_t>(current);
  const int32_t a32 = static_cast<int32_t>(boundA);
  const int32_t b32 = static_cast<int32_t>(boundB);
  asm volatile("min    %[lo], %[a],  %[b]    \n"
               "max    %[hi], %[a],  %[b]    \n"
               "sub    %[t1], %[c],  %[lo]   \n"
               "sub    %[t2], %[hi], %[c]    \n"
               "or     %[t1], %[t1], %[t2]   \n"
               "extui  %[t1], %[t1], 31, 1   \n"
               : [lo] "=&r"(lo), [hi] "=&r"(hi), [t1] "=&r"(t1), [t2] "=&r"(t2)
               : [c] "r"(c32), [a] "r"(a32), [b] "r"(b32));
  return t1 == 0;
#else
  const uint16_t lo = (boundA <= boundB) ? boundA : boundB;
  const uint16_t hi = (boundA <= boundB) ? boundB : boundA;
  return current >= lo && current <= hi;
#endif
}

/**
 * @brief Pipeline-interleaved zero-overhead-loop (`loopnez`) batch evaluator for precompiled
 *        analog ranges.
 *
 * Evaluates all `count` (1..8) ranges from contiguous 8-byte `RangeBoundsHot` entries with
 * zero conditional branches, zero load-use pipeline bubbles, and zero loop-back penalty.
 *
 * @return Bitmask where bit i == 1 iff range i is enabled and active for `val`.
 */
FORCE_INLINE uint8_t asm_eval_range_batch(uint16_t val, const RangeBoundsHot* __restrict__ bounds, uint8_t count,
                                          uint8_t enabledMask, uint8_t prevMask) {
  if (UNLIKELY(count == 0U || enabledMask == 0U)) {
    return 0U;
  }
#if defined(__XTENSA__) || defined(ESP32)
  const RangeBoundsHot* ptr = bounds;
  uint32_t pm = static_cast<uint32_t>(prevMask);
  uint32_t nm = 0U;
  uint32_t bit = 1U;
  const uint32_t v32 = static_cast<uint32_t>(val);
  const uint32_t cnt = static_cast<uint32_t>(count);
  uint32_t lo, hi, exLo, exHi, was;
  asm volatile("loopnez %[cnt], 1f               \n"
               "l16ui   %[lo],   %[p], 0         \n"
               "l16ui   %[hi],   %[p], 2         \n"
               "l16ui   %[exLo], %[p], 4         \n"
               "l16ui   %[exHi], %[p], 6         \n"
               "extui   %[was],  %[pm], 0, 1     \n"
               "srli    %[pm],   %[pm], 1        \n"
               "addi    %[p],    %[p], 8         \n"
               "movnez  %[lo],   %[exLo], %[was] \n"
               "movnez  %[hi],   %[exHi], %[was] \n"
               "sub     %[exLo], %[v],    %[lo]  \n"
               "sub     %[exHi], %[hi],   %[v]   \n"
               "or      %[exLo], %[exLo], %[exHi]\n"
               "or      %[was],  %[nm],   %[bit] \n"
               "extui   %[exLo], %[exLo], 31, 1  \n"
               "moveqz  %[nm],   %[was],  %[exLo]\n"
               "slli    %[bit],  %[bit],  1      \n"
               "1:                               \n"
               : [p] "+&r"(ptr), [pm] "+&r"(pm), [nm] "+&r"(nm), [bit] "+&r"(bit), [lo] "=&r"(lo), [hi] "=&r"(hi),
                 [exLo] "=&r"(exLo), [exHi] "=&r"(exHi), [was] "=&r"(was)
               : [cnt] "r"(cnt), [v] "r"(v32)
               : "memory");
  return static_cast<uint8_t>(nm & static_cast<uint32_t>(enabledMask));
#else
  uint8_t nextMask = 0U;
  for (uint8_t i = 0; i < count; ++i) {
    const bool wasIn = ((prevMask >> i) & 1U) != 0U;
    const uint16_t lo = wasIn ? bounds[i].exitMin : bounds[i].minVal;
    const uint16_t hi = wasIn ? bounds[i].exitMax : bounds[i].maxVal;
    if (val >= lo && val <= hi) {
      nextMask |= static_cast<uint8_t>(1U << i);
    }
  }
  return static_cast<uint8_t>(nextMask & enabledMask);
#endif
}

/**
 * @brief Division-free, bit-exact proportional ADC-to-PWM duty mapper.
 *
 * Replaces slow ~160-cycle 64-bit signed division (`__divdi3`) with branchless clamping
 * and precomputed Granlund-Montgomery 32-bit reciprocal multiplication (~12 cycles total).
 * Preserves exact midpoint rounding symmetry for both positive and inverted output spans.
 */
FORCE_INLINE uint16_t asm_proportional_map_u16(uint16_t adcValue, uint16_t rangeMin, uint16_t rangeMax,
                                               uint16_t outMinDuty, uint16_t outMaxDuty, uint16_t targetMaxDuty,
                                               const FastDivU32& invInSpan) {
  if (UNLIKELY(rangeMax <= rangeMin)) {
    return outMaxDuty;
  }
  const uint16_t clampedIn = asm_clamp_u16(static_cast<int32_t>(adcValue), rangeMin, rangeMax);
  const uint32_t inSpan = static_cast<uint32_t>(rangeMax - rangeMin);
  const uint32_t inPos = static_cast<uint32_t>(clampedIn - rangeMin);
  const uint32_t halfInSpan = inSpan >> 1;

  int32_t mapped;
  if (outMaxDuty >= outMinDuty) {
    const uint32_t absOutSpan = static_cast<uint32_t>(outMaxDuty - outMinDuty);
    const uint32_t absNum = inPos * absOutSpan + halfInSpan;
    const uint32_t delta = asm_fast_div_u32(absNum, invInSpan);
    mapped = static_cast<int32_t>(outMinDuty) + static_cast<int32_t>(delta);
  } else {
    const uint32_t absOutSpan = static_cast<uint32_t>(outMinDuty - outMaxDuty);
    const uint32_t absNum = inPos * absOutSpan + halfInSpan;
    const uint32_t delta = asm_fast_div_u32(absNum, invInSpan);
    mapped = static_cast<int32_t>(outMinDuty) - static_cast<int32_t>(delta);
  }
  return asm_clamp_u16(mapped, 0U, targetMaxDuty);
}

} // namespace xtensa_asm
} // namespace uniuno
