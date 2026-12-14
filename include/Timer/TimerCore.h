/**
 * @file TimerCore.h
 * @brief Core time source management for Timer system
 * @author uniuno
 *
 * PURPOSE: Single Responsibility - Manage time source only
 * RESPONSIBILITY: Provide current time to all timer components
 *
 * WHY THIS FILE EXISTS:
 *   - Separates time source logic from timer management
 *   - Allows easy time source injection for testing
 *   - Single point of time access for entire system
 */

#pragma once

#ifdef ARDUINO
#include <Arduino.h>
#else
#include <native/millis.hpp>
#endif

#if defined(ESP32)
#include <esp_attr.h>
#endif
#ifndef IRAM_ATTR
#define IRAM_ATTR
#endif

#include <Optimization/CompilerTraits.h>

namespace uniuno {

/**
 * @class TimerCore
 * @brief Manages time source for timer system
 *
 * SINGLE RESPONSIBILITY: Provide current time
 *
 * OPTIMIZATION: Direct-call fast-path for default `millis` eliminates Xtensa indirect
 * `callx8` branch-target pipeline flush in production while preserving custom test clock injection.
 */
class TimerCore {
public:
  /**
   * @brief Constructor with custom time source
   * @param time_source Function pointer returning current time in milliseconds
   */
  explicit TimerCore(unsigned long (*time_source)() = millis)
      : time_source_(time_source), is_default_millis_(time_source == millis) {}

  /**
   * @brief Get current time in milliseconds
   * @return Current time
   *
   * OPTIMIZATION: Direct millis() call avoids indirect callx8 pipeline flush when using default clock.
   */
  FORCE_INLINE unsigned long now() const {
    if (LIKELY(is_default_millis_)) {
      return millis();
    }
    return time_source_();
  }

  /**
   * @brief Set new time source
   * @param time_source New time source function pointer
   */
  void setTimeSource(unsigned long (*time_source)()) {
    time_source_ = time_source;
    is_default_millis_ = (time_source == millis);
  }

private:
  unsigned long (*time_source_)();
  bool is_default_millis_;
};

} // namespace uniuno
