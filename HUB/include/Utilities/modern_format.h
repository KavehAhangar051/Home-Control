#ifndef ACHAEMENID_MODERN_FORMAT_H
#define ACHAEMENID_MODERN_FORMAT_H

#pragma once

#ifndef FMT_HEADER_ONLY
#define FMT_HEADER_ONLY 1
#endif

#include <fmt/core.h>
#include <fmt/format.h>
#include <fmt/printf.h>

#include <cstddef>
#include <cstdio>
#include <cstring>
#include <string>
#include <utility>

namespace uniuno {
namespace fmt_util {

/**
 * Bounded, compile-time-checked {fmt} formatting into a fixed-size stack buffer.
 * Always null-terminates when capacity > 0 and returns the length the full
 * formatted output would have (snprintf semantics) so truncation is detectable.
 */
template <typename... Args>
inline std::size_t format_bounded(char* out, std::size_t capacity,
                                  fmt::format_string<Args...> format,
                                  Args&&... args) {
  if (!out || capacity == 0) return 0;
  const auto result = fmt::format_to_n(out, capacity - 1, format, std::forward<Args>(args)...);
  out[result.size < capacity - 1 ? result.size : capacity - 1] = '\0';
  return result.size;
}

/**
 * Safe printf-compatible formatting into a bounded buffer, for legacy %-style
 * call sites. Uses fmt::sprintf (inline 500-char buffer, type-safe, overflow-safe)
 * and truncates explicitly to the caller's capacity.
 */
template <typename... Args>
inline std::size_t printf_bounded(char* out, std::size_t capacity, const char* format,
                                  const Args&... args) {
  if (!out || capacity == 0) return 0;
  const std::string formatted = fmt::sprintf(format, args...);
  const std::size_t copyLen = formatted.size() < capacity - 1 ? formatted.size() : capacity - 1;
  std::memcpy(out, formatted.data(), copyLen);
  out[copyLen] = '\0';
  return formatted.size();
}

} // namespace fmt_util
} // namespace uniuno

#endif // ACHAEMENID_MODERN_FORMAT_H
