#ifndef ACHAEMENID_FMT_ARDUINO_H
#define ACHAEMENID_FMT_ARDUINO_H

#pragma once

// Opt-in {fmt} integration for Arduino types. Include after <Arduino.h> in
// firmware translation units that format String / IPAddress values directly.
#include <Arduino.h>
#include <Utilities/modern_format.h>

#include <iterator>

#if (defined(ESP32) || defined(ESP8266)) && defined(__has_include)
#  if __has_include(<IPAddress.h>)
#    include <IPAddress.h>
#    define ACHAEMENID_FMT_HAS_ARDUINO_IPADDRESS 1
#  endif
#endif

/**
 * Output iterator that appends characters directly into an Arduino String,
 * avoiding an intermediate std::string for dynamic formatted messages.
 * Usage: fmt::format_to(uniuno::fmt_util::StringAppender(out), FMT_COMPILE("..."), args...);
 */
struct StringAppender {
  using iterator_category = std::output_iterator_tag;
  using value_type = char;
  using difference_type = std::ptrdiff_t;
  using pointer = void;
  using reference = void;

  explicit StringAppender(String& target) : str_(&target) {}
  StringAppender& operator*() { return *this; }
  StringAppender& operator++() { return *this; }
  StringAppender operator++(int) { return *this; }
  StringAppender& operator=(char c) {
    str_->concat(c);
    return *this;
  }

private:
  String* str_;
};

template <>
struct fmt::formatter<String> : fmt::formatter<fmt::string_view> {
  template <typename FormatContext>
  auto format(const String& value, FormatContext& ctx) const -> decltype(ctx.out()) {
    return fmt::formatter<fmt::string_view>::format(
        fmt::string_view(value.c_str() != nullptr ? value.c_str() : "", value.length()), ctx);
  }
};

#ifdef ACHAEMENID_FMT_HAS_ARDUINO_IPADDRESS
template <>
struct fmt::formatter<IPAddress> : fmt::formatter<String> {
  template <typename FormatContext>
  auto format(const IPAddress& value, FormatContext& ctx) const -> decltype(ctx.out()) {
    return fmt::formatter<String>::format(value.toString(), ctx);
  }
};
#endif

#endif // ACHAEMENID_FMT_ARDUINO_H
