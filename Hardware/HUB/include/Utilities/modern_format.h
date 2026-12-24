#ifndef ACHAEMENID_MODERN_FORMAT_H
#define ACHAEMENID_MODERN_FORMAT_H

#pragma once

#ifndef FMT_HEADER_ONLY
#define FMT_HEADER_ONLY 1
#endif

// Arduino-ESP32 defines the PROGMEM macro F(x), which collides with fmt 9.1.0's
// `template <typename F> normalize(...)` and its `F(1)` expression in format.h.
// Temporarily hide F while parsing {fmt} headers, then restore it for firmware code.
#ifdef F
#pragma push_macro("F")
#undef F
#define ACHAEMENID_FMT_F_MACRO_SAVED 1
#endif

#include <fmt/compile.h>
#include <fmt/core.h>
#include <fmt/format.h>
#include <fmt/printf.h>

#ifdef ACHAEMENID_FMT_F_MACRO_SAVED
#pragma pop_macro("F")
#undef ACHAEMENID_FMT_F_MACRO_SAVED
#endif

#include <cstddef>
#include <cstdio>
#include <cstring>
#include <string>
#include <type_traits>
#include <utility>

namespace uniuno {
namespace fmt_util {

/** Promotes enum arguments to their underlying integer for fmt's printf API. */
template <typename T>
inline auto normalize_printf_arg(const T& value) ->
    typename std::enable_if<std::is_enum<T>::value, typename std::underlying_type<T>::type>::type {
  return static_cast<typename std::underlying_type<T>::type>(value);
}

template <typename T>
inline auto normalize_printf_arg(const T& value) -> typename std::enable_if<!std::is_enum<T>::value, const T&>::type {
  return value;
}

// Match printf's "(null)" behavior for null C strings instead of asserting in {fmt}.
inline const char* normalize_printf_arg(const char* value) {
  return value != nullptr ? value : "(null)";
}
inline const char* normalize_printf_arg(char* value) {
  return value != nullptr ? value : "(null)";
}

/** Safe printf-compatible formatting with enum promotion. */
template <typename... Args> inline std::string sprintf(const char* format, const Args&... args) {
  return ::fmt::sprintf(format, normalize_printf_arg(args)...);
}

/**
 * Bounded, compile-time-checked {fmt} formatting into a fixed-size stack buffer.
 * Accepts FMT_STRING(...) (checked) or FMT_COMPILE(...) (checked + compiled at
 * compile time on C++17 targets, no runtime format-string parsing).
 * Always NUL-terminates when capacity > 0 and returns the length the full
 * formatted output would have (snprintf semantics) so truncation is detectable.
 */
template <typename Format, typename... Args>
inline std::size_t format_bounded(char* out, std::size_t capacity, const Format& format, Args&&... args) {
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
inline std::size_t printf_bounded(char* out, std::size_t capacity, const char* format, const Args&... args) {
  if (!out || capacity == 0) return 0;
  const std::string formatted = sprintf(format, args...);
  const std::size_t copyLen = formatted.size() < capacity - 1 ? formatted.size() : capacity - 1;
  std::memcpy(out, formatted.data(), copyLen);
  out[copyLen] = '\0';
  return formatted.size();
}

/**
 * Type-safe, overflow-safe drop-in replacement for Serial.printf.
 * Keeps %-style format strings working while eliminating varargs UB and
 * newlib's unbounded printf formatter. On native builds writes to stdout.
 */
template <typename... Args> inline void serialPrintf(const char* format, const Args&... args) {
  const std::string line = sprintf(format, args...);
#ifdef ARDUINO
  Serial.print(line.c_str());
#else
  ::fputs(line.c_str(), stdout);
#endif
}

} // namespace fmt_util
} // namespace uniuno

#endif // ACHAEMENID_MODERN_FORMAT_H
