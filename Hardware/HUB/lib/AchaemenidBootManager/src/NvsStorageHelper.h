#ifndef NVS_STORAGE_HELPER_H
#define NVS_STORAGE_HELPER_H

#include <Optimization/CompilerTraits.h>
#include <Preferences.h>
#include <stddef.h>
#include <stdint.h>

namespace uniuno {
namespace nvs_helper {

/**
 * @brief Formats "<bank><index>" (e.g. "a0".."a47") into a small stack buffer in ~5 cycles
 * without invoking snprintf() format-string parsing or hardware/software integer division.
 * Precondition: 0 <= index < 100, out has capacity >= 4 bytes.
 */
FORCE_INLINE void formatBankIndexKey(char* out, char bank, int index) {
  out[0] = bank;
  if (LIKELY(index < 10)) {
    out[1] = static_cast<char>('0' + index);
    out[2] = '\0';
    return;
  }
  // Division-free 2-digit decimal split for 10..99 (covers MAX_SEGMENTS=48, MAX_AUX_NODES=16, MAX_HW_MODULES=8)
  const uint32_t u = static_cast<uint32_t>(index);
  const uint32_t tens = (u * 205U) >> 11; // Exact floor(u / 10) for all u in [0..1028]
  const uint32_t ones = u - (tens * 10U);
  out[1] = static_cast<char>('0' + tens);
  out[2] = static_cast<char>('0' + ones);
  out[3] = '\0';
}

/**
 * @brief Returns compile-time Flash literal for bank count metadata key ("aCount" / "bCount").
 */
FORCE_INLINE const char* getBankCountKey(char bank) {
  return (bank == 'a') ? "aCount" : "bCount";
}

/**
 * @brief Returns compile-time Flash literal for bank version metadata key ("aVer" / "bVer").
 */
FORCE_INLINE const char* getBankVersionKey(char bank) {
  return (bank == 'a') ? "aVer" : "bVer";
}

/**
 * @brief Reads the active NVS bank identifier ('a', 'b', or '\0' if unset/invalid)
 * with zero Arduino String heap allocation on ESP32.
 */
FORCE_INLINE char readActiveBankChar(Preferences& prefs) {
#ifdef ESP32
  char buf[4];
  buf[0] = '\0';
  const size_t len = prefs.getString("active", buf, sizeof(buf));
  if (len == 1U && (buf[0] == 'a' || buf[0] == 'b')) {
    return buf[0];
  }
  return '\0';
#else
  const String active = prefs.getString("active", "");
  if (active.length() == 1U && (active[0] == 'a' || active[0] == 'b')) {
    return active[0];
  }
  return '\0';
#endif
}

} // namespace nvs_helper
} // namespace uniuno

#endif // NVS_STORAGE_HELPER_H
