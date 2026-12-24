#ifndef logging_h
#define logging_h
#pragma once

#include <ProjectConfig.h>
#include <stdio.h>
#include <Utilities/modern_format.h>

// Namespaced to avoid colliding with NimBLE-Arduino's log_common.h LOG_LEVEL_*
// macros (0..4), which would otherwise override our 0..600 threshold scale.
#define ACHAEMENID_LOG_LEVEL_TRACE 0
#define ACHAEMENID_LOG_LEVEL_DEBUG 100
#define ACHAEMENID_LOG_LEVEL_INFO 200
#define ACHAEMENID_LOG_LEVEL_NOTICE 250
#define ACHAEMENID_LOG_LEVEL_WARNING 300
#define ACHAEMENID_LOG_LEVEL_ERROR 400
#define ACHAEMENID_LOG_LEVEL_CRITICAL 500
#define ACHAEMENID_LOG_LEVEL_ALERT 550
#define ACHAEMENID_LOG_LEVEL_EMERGENCY 600

#ifndef LOG_LEVEL
#define LOG_LEVEL ACHAEMENID_LOG_LEVEL
#endif

#ifdef ARDUINO
#include <Arduino.h>
#endif

namespace uniuno {
namespace log_detail {

inline const char* levelName(int level) {
  switch (level) {
  case ACHAEMENID_LOG_LEVEL_DEBUG:
    return "DEBUG";
  case ACHAEMENID_LOG_LEVEL_INFO:
    return "INFO";
  case ACHAEMENID_LOG_LEVEL_NOTICE:
    return "NOTICE";
  case ACHAEMENID_LOG_LEVEL_WARNING:
    return "WARNING";
  case ACHAEMENID_LOG_LEVEL_ERROR:
    return "ERROR";
  case ACHAEMENID_LOG_LEVEL_CRITICAL:
    return "CRITICAL";
  case ACHAEMENID_LOG_LEVEL_ALERT:
    return "ALERT";
  case ACHAEMENID_LOG_LEVEL_EMERGENCY:
    return "EMERGENCY";
  default:
    return "TRACE";
  }
}

// Single linkonce cold helper: shrinks every log call site from 5 Serial calls to 1
// and acquires the HardwareSerial mutex only once per line (faster + atomic + huge Flash savings).
inline __attribute__((noinline, cold)) void emitMsg(int level, const char* file, int line, const char* msg) {
#if ACHAEMENID_LOG_INCLUDE_FILE_LINE
  const std::string text = ::fmt::format(FMT_COMPILE("[{}]::[{}:{}]:{}\n"), levelName(level), file, line, msg);
#else
  (void)file;
  (void)line;
  const std::string text = ::fmt::format(FMT_COMPILE("[{}]: {}\n"), levelName(level), msg);
#endif
#ifdef ARDUINO
  Serial.print(text.c_str());
#else
  ::fputs(text.c_str(), stdout);
#endif
}

// Compile-time-checked, compile-time-compiled {fmt} formatting for all *F log
// macros. FMT_COMPILE parses the format string at compile time on C++17 targets
// (zero runtime format parsing); enum arguments are promoted automatically.
template <typename Format, typename... Args>
inline __attribute__((noinline, cold)) void emitFmt(int level, const char* file, int line, const Format& fmt,
                                                    const Args&... args) {
  emitMsg(level, file, line, ::fmt::format(fmt, ::uniuno::fmt_util::normalize_printf_arg(args)...).c_str());
}

} // namespace log_detail
} // namespace uniuno

#if ACHAEMENID_LOG_INCLUDE_FILE_LINE
#define LOG(level, msg)                                                                                                 \
  do {                                                                                                                  \
    if (LOG_LEVEL <= (level)) {                                                                                         \
      ::uniuno::log_detail::emitMsg((level), __FILE__, __LINE__, (msg));                                                \
    }                                                                                                                   \
  } while (0)
#define LOGF(level, f_, ...)                                                                                            \
  do {                                                                                                                  \
    if (LOG_LEVEL <= (level)) {                                                                                         \
      ::uniuno::log_detail::emitFmt((level), __FILE__, __LINE__, (f_), __VA_ARGS__);                                    \
    }                                                                                                                   \
  } while (0)
#else
#define LOG(level, msg)                                                                                                 \
  do {                                                                                                                  \
    if (LOG_LEVEL <= (level)) {                                                                                         \
      ::uniuno::log_detail::emitMsg((level), nullptr, 0, (msg));                                                        \
    }                                                                                                                   \
  } while (0)
#define LOGF(level, f_, ...)                                                                                            \
  do {                                                                                                                  \
    if (LOG_LEVEL <= (level)) {                                                                                         \
      ::uniuno::log_detail::emitFmt((level), nullptr, 0, (f_), __VA_ARGS__);                                            \
    }                                                                                                                   \
  } while (0)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_TRACE
#define TRACE(msg)                                                                                                      \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_TRACE, msg);                                                                               \
  }
#define TRACEF(f_, ...)                                                                                                 \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_TRACE, f_, __VA_ARGS__);                                                                  \
  }
#else
#define TRACE(msg)
#define TRACEF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_DEBUG
#define DEBUG(msg)                                                                                                      \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_DEBUG, msg);                                                                               \
  }
#define DEBUGF(f_, ...)                                                                                                 \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_DEBUG, f_, __VA_ARGS__);                                                                  \
  }
#else
#define DEBUG(msg)
#define DEBUGF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_INFO
#define INFO(msg)                                                                                                       \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_INFO, msg);                                                                                \
  }
#define INFOF(f_, ...)                                                                                                  \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_INFO, f_, __VA_ARGS__);                                                                   \
  }
#else
#define INFO(msg)
#define INFOF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_NOTICE
#define NOTICE(msg)                                                                                                     \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_NOTICE, msg);                                                                              \
  }
#define NOTICEF(f_, ...)                                                                                                \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_NOTICE, f_, __VA_ARGS__);                                                                 \
  }
#else
#define NOTICE(msg)
#define NOTICEF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_WARNING
#define WARNING(msg)                                                                                                    \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_WARNING, msg);                                                                             \
  }
#define WARNINGF(f_, ...)                                                                                               \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_WARNING, f_, __VA_ARGS__);                                                                \
  }
#else
#define WARNING(msg)
#define WARNINGF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_ERROR
#define ERROR(msg)                                                                                                      \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_ERROR, msg);                                                                               \
  }
#define ERRORF(f_, ...)                                                                                                 \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_ERROR, f_, __VA_ARGS__);                                                                  \
  }
#else
#define ERROR(msg)
#define ERRORF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_CRITICAL
#define CRITICAL(msg)                                                                                                   \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_CRITICAL, msg);                                                                            \
  }
#define CRITICALF(f_, ...)                                                                                              \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_CRITICAL, f_, __VA_ARGS__);                                                               \
  }
#else
#define CRITICAL(msg)
#define CRITICALF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_ALERT
#define ALERT(msg)                                                                                                      \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_ALERT, msg);                                                                               \
  }
#define ALERTF(f_, ...)                                                                                                 \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_ALERT, f_, __VA_ARGS__);                                                                  \
  }
#else
#define ALERT(msg)
#define ALERTF(f_, ...)
#endif

#if LOG_LEVEL <= ACHAEMENID_LOG_LEVEL_EMERGENCY
#define EMERGENCY(msg)                                                                                                  \
  {                                                                                                                     \
    LOG(ACHAEMENID_LOG_LEVEL_EMERGENCY, msg);                                                                           \
  }
#define EMERGENCYF(f_, ...)                                                                                             \
  {                                                                                                                     \
    LOGF(ACHAEMENID_LOG_LEVEL_EMERGENCY, f_, __VA_ARGS__);                                                              \
  }
#else
#define EMERGENCY(msg)
#define EMERGENCYF(f_, ...)
#endif

#endif