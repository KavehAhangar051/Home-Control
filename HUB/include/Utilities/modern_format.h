#ifndef ACHAEMENID_MODERN_FORMAT_H
#define ACHAEMENID_MODERN_FORMAT_H

#pragma once

#include <ProjectConfig.h>

#ifndef FMT_HEADER_ONLY
#define FMT_HEADER_ONLY 1
#endif

// fmt 9.1.0 includes <locale> unless FMT_STATIC_THOUSANDS_SEPARATOR is set.
// On statically linked ESP32 toolchains <locale> drags in std::locale/numpunct
// globals (~4-8 KB of .data + .bss) plus hundreds of KB of Flash. No format
// string in this firmware uses localized ({:L}) formatting, so use a static
// thousands separator and keep the locale machinery out of the link entirely.
#ifndef FMT_STATIC_THOUSANDS_SEPARATOR
#define FMT_STATIC_THOUSANDS_SEPARATOR ','
#endif

// Parse the C++ standard library before Arduino.h: Arduino defines min()/max()
// macros that break unguarded std::numeric_limits<T>::min/max() declarations.
#include <algorithm>
#include <cstddef>
#include <cstdio>
#include <cstring>
#include <limits>
#include <string>
#include <type_traits>
#include <utility>

// On Arduino builds, include Arduino.h before defining serialPrintf: ESP32 Core
// defines `Serial` as a macro (Serial0) in HardwareSerial.h, and two-phase name
// lookup requires that macro to exist when the template body is parsed.
#ifdef ARDUINO
#include <Arduino.h>
#endif

// Arduino-ESP32 defines PROGMEM macro F(x) and function-like min()/max() macros.
// F collides with fmt 9.1.0's `template <typename F> normalize(...)` and its
// `F(1)` expression in format.h; min/max collide with STL headers pulled in by
// fmt. Hide these macros while parsing {fmt} headers, then restore them.
#ifdef F
#pragma push_macro("F")
#undef F
#define ACHAEMENID_FMT_F_MACRO_SAVED 1
#endif
#ifdef min
#pragma push_macro("min")
#undef min
#define ACHAEMENID_FMT_MIN_MACRO_SAVED 1
#endif
#ifdef max
#pragma push_macro("max")
#undef max
#define ACHAEMENID_FMT_MAX_MACRO_SAVED 1
#endif

#include <fmt/compile.h>
#include <fmt/core.h>
#include <fmt/format.h>
#include <fmt/printf.h>

#ifdef ACHAEMENID_FMT_MAX_MACRO_SAVED
#pragma pop_macro("max")
#undef ACHAEMENID_FMT_MAX_MACRO_SAVED
#endif
#ifdef ACHAEMENID_FMT_MIN_MACRO_SAVED
#pragma pop_macro("min")
#undef ACHAEMENID_FMT_MIN_MACRO_SAVED
#endif
#ifdef ACHAEMENID_FMT_F_MACRO_SAVED
#pragma pop_macro("F")
#undef ACHAEMENID_FMT_F_MACRO_SAVED
#endif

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
 * Zero-heap printf-compatible formatting into a fixed inline stack buffer.
 * Only spills to the heap if the formatted line exceeds
 * ACHAEMENID_LOG_LINE_BUF_SIZE (256 B by default). Returns the full length the
 * formatted output would have (snprintf semantics) so truncation is detectable.
 */
template <typename... Args>
inline std::size_t printf_bounded(char* out, std::size_t capacity, const char* format, const Args&... args) {
  if (!out || capacity == 0) return 0;
  fmt::basic_memory_buffer<char, ACHAEMENID_LOG_LINE_BUF_SIZE> buf;
  fmt::detail::vprintf(buf, fmt::string_view(format),
                       fmt::basic_format_args<fmt::basic_printf_context_t<char>>(
                           fmt::make_format_args<fmt::basic_printf_context_t<char>>(normalize_printf_arg(args)...)));
  const std::size_t copyLen = buf.size() < capacity - 1 ? buf.size() : capacity - 1;
  std::memcpy(out, buf.data(), copyLen);
  out[copyLen] = '\0';
  return buf.size();
}

/**
 * Type-safe, overflow-safe, zero-heap drop-in replacement for Serial.printf.
 * Keeps %-style format strings working while eliminating varargs UB and
 * newlib's unbounded printf formatter. Formats into an inline stack buffer and
 * emits one Serial.write() call (single mutex acquisition, no std::string, no
 * heap allocation). On native builds writes to stdout.
 */
template <typename... Args> inline void serialPrintf(const char* format, const Args&... args) {
  fmt::basic_memory_buffer<char, ACHAEMENID_LOG_LINE_BUF_SIZE> buf;
  fmt::detail::vprintf(buf, fmt::string_view(format),
                       fmt::basic_format_args<fmt::basic_printf_context_t<char>>(
                           fmt::make_format_args<fmt::basic_printf_context_t<char>>(normalize_printf_arg(args)...)));
#ifdef ARDUINO
  Serial.write(reinterpret_cast<const uint8_t*>(buf.data()), buf.size());
#else
  ::fwrite(buf.data(), 1, buf.size(), stdout);
#endif
}

} // namespace fmt_util
} // namespace uniuno

#endif // ACHAEMENID_MODERN_FORMAT_H
