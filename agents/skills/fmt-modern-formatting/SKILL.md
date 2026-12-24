---
name: fmt-modern-formatting
description: Use when writing or reviewing C++ string formatting in Home-Control firmware (ESP32, ESP8266, native, ESP-IDF), replacing printf/sprintf/vsnprintf/Serial.printf, or working with the vendored fmtlib/fmt headers.
license: MIT
metadata:
  source: "fmtlib/fmt"
  version: "9.1.0"
---

# Modern C++ formatting — {fmt} in Home-Control

Based on [fmtlib/fmt](https://github.com/fmtlib/fmt) ("A modern formatting library"), vendored as a minimal header-only distribution (9.1.0) in [Hardware/HUB/include/fmt](../../../../Hardware/HUB/include/fmt/README.md). Canonical hardware rules remain [Hardware/AGENTS.md](../../../../Hardware/AGENTS.md) and [parent AGENTS.md](../../../../AGENTS.md).

## Core rules

- Prefer `fmt::format(FMT_COMPILE("...{}..."), args...)` for new formatted strings; mismatched arguments fail at compile time and C++17 targets compile the format string at compile time.
- Use `uniuno::fmt_util::format_bounded(buf, sizeof(buf), FMT_COMPILE("..."), args...)` from [modern_format.h](../../../../Hardware/HUB/include/Utilities/modern_format.h) whenever writing into a fixed-size stack buffer; it NUL-terminates and returns the would-be length so truncation is visible.
- Use `uniuno::fmt_util::serialPrintf` for `%`-style diagnostics, `uniuno::fmt_util::printf_bounded` / `uniuno::fmt_util::sprintf` for bounded/dynamic `%`-style text (both promote enums), and `writer.appendCompiled` in `FixedJsonWriter` for zero-temporary JSON appending.
- Opt into Arduino `String`/`IPAddress` formatters and `StringAppender` with [fmt_arduino.h](../../../../Hardware/HUB/include/Utilities/fmt_arduino.h).
- Do not introduce `sprintf`, `snprintf`, `vsnprintf`, `Serial.printf`, or `String` concatenation chains for structured text; all existing sites are migrated.
- All build targets must keep `-D FMT_HEADER_ONLY=1` and the `Hardware/HUB/include` include path. See [Modern formatting guide](../../../../Hardware/docs/MODERN-FORMATTING.md).

## Gotchas

- `uint8_t` / `int8_t` values format as characters with `{}`; use `{:d}` for numeric IDs, channels, and IP octets (safe for all integer widths).
- Literal `{` / `}` in `{}` format strings (e.g. JSON) must be escaped as `{{` / `}}`.
- Never include `<fmt/*.h>` directly in Arduino code; include `Utilities/modern_format.h` (or `logging.h`) so Arduino's `F()` PROGMEM macro is temporarily hidden while parsing fmt 9.1.0 headers.
- `FMT_COMPILE` is compile-time compilation on C++17 targets and `FMT_STRING` (validation only) on C++14 targets.
- With `-fno-exceptions`, `FMT_EXCEPTIONS` is disabled and invalid format strings assert rather than throw.
- Guard nullable `const char*` values, and use `fmt::string_view(data, len)` for non-NUL-terminated buffers.
- Never edit vendored `Hardware/HUB/include/fmt/*.h` files in place; upgrade the distribution as a unit.
