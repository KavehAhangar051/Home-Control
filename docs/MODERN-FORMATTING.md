# Modern C++ formatting with {fmt}

Home-Control vendors [fmtlib/fmt](https://github.com/fmtlib/fmt) `9.1.0` (MIT, `Hardware/HUB/include/fmt/LICENSE.rst`) as a **minimal header-only distribution**: `core.h`, `format.h`, `format-inl.h`, and `printf.h`. Build flags enable `-D FMT_HEADER_ONLY=1` in `Hardware/HUB/platformio.ini`, the parent `platformio.ini`, `Hardware/AuxNodes/esp8266_01/platformio.ini`, and `Hardware/HUB/firmware/src/CMakeLists.txt`.

## Why

`{fmt}` replaces unsafe `sprintf`/`vsnprintf` and ad-hoc `String` concatenation with a fast, type-safe formatter: automatic memory management, bounded stack-buffer helpers, compile-time format-string checks, positional arguments for localization, and a safe `printf` compatibility API for legacy `%`-style call sites.

## Usage rules

- **New formatted strings:** use `fmt::format` with `{}` placeholders and a compile-time literal or `FMT_STRING(...)` so mismatches fail at compile time.
  ```cpp
  const std::string line = fmt::format(FMT_STRING("[{}] {}: {}\n"), level, message);
  ```
- **Fixed-size stack buffers (topics, commands, NVS keys):** use `uniuno::fmt_util::format_bounded(out, sizeof(out), FMT_STRING("{}{}"), a, b)` from `Utilities/modern_format.h`. It always null-terminates, returns the would-be length for truncation detection, and never overflows.
- **Legacy `%`-style logging:** `Utilities/logging.h` routes all existing `*F` macros through `fmt::sprintf` via `emitFmt`. This preserves call sites while removing `va_list`/`vsnprintf` fixed-buffer truncation and type mismatches. `fmt::sprintf` uses a 500-char inline buffer, so typical log lines do not allocate on the heap; production builds with `LOG_LEVEL=999` compile logs out entirely.
- **New code should not introduce** `sprintf`, `vsnprintf`, unbounded `strcat`, or `String` chains for structured text.
- **Do not edit** `Hardware/HUB/include/fmt/*.h` directly; upgrade the vendored version as a unit and update this document.

## Gotchas (embedded-specific)

- **`uint8_t` / `char` placeholders:** `fmt::format("{}", uint8_t{7})` prints a character, not `"7"`. Use `{:d}` or `static_cast<unsigned>(value)` for byte-sized numeric IDs and channels.
- **Runtime format strings:** compile-time checking requires a literal or `FMT_STRING(...)`. If the format string is truly dynamic, wrap it explicitly with `fmt::runtime(...)`.
- **`-fno-exceptions` builds:** `FMT_EXCEPTIONS` is auto-disabled; format errors assert instead of throwing. Always keep checked literals paired with correctly typed arguments.
- **Null pointers:** `fmt` rejects a null `const char*` passed to `{}` for `%s`-equivalent values; guard nullable C strings as the existing code already does (`evt->id ? evt->id : ""`).
- **Version alignment:** all three build systems must define `FMT_HEADER_ONLY=1` and include `Hardware/HUB/include` (or `include` inside `HUB`) so the headers resolve identically on ESP32, ESP8266, native, and ESP-IDF component builds.
