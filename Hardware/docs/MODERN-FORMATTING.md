# Modern C++ formatting with {fmt}

Home-Control vendors [fmtlib/fmt](https://github.com/fmtlib/fmt) `9.1.0` (MIT, `Hardware/HUB/include/fmt/LICENSE.rst`) as a **minimal header-only distribution**: `core.h`, `format.h`, `format-inl.h`, `compile.h`, and `printf.h`. Build flags enable `-D FMT_HEADER_ONLY=1` in `Hardware/HUB/platformio.ini`, the parent `platformio.ini`, `Hardware/AuxNodes/esp8266_01/platformio.ini`, and `Hardware/HUB/firmware/src/CMakeLists.txt`.

## Why

`{fmt}` replaces unsafe `sprintf`/`vsnprintf`/`Serial.printf`/`String` concatenation with a fast, type-safe formatter: automatic memory management, bounded stack-buffer helpers, compile-time format-string checking and compilation, `fmt::join` for ranges, positional arguments for localization, and a safe `printf` compatibility API. On this firmware **all** `snprintf`/`vsnprintf` and direct `Serial.printf` calls have been migrated, and all `*F` log macros use compile-time compiled `{fmt}` format strings.

## Usage rules

| Need | Use |
|---|---|
| New formatted string | `fmt::format(FMT_COMPILE("...{}..."), args...)` |
| Fixed-size stack buffer (topics, NVS keys, JSON, MACs) | `uniuno::fmt_util::format_bounded(buf, sizeof(buf), FMT_COMPILE("..."), args...)` |
| Append compiled output into `FixedJsonWriter` | `writer.appendCompiled(FMT_COMPILE("..."), args...)` |
| Append into an Arduino `String` without a temporary | `fmt::format_to(StringAppender(str), FMT_COMPILE("..."), args...)` (`Utilities/fmt_arduino.h`) |
| Legacy `%`-style diagnostics | `uniuno::fmt_util::serialPrintf("%s ...", ...)` |
| Legacy `%`-style bounded buffer | `uniuno::fmt_util::printf_bounded(buf, sizeof(buf), "%s ...", ...)` |
| Dynamic error messages (`ErrorHandler`, OTA replies) | `uniuno::fmt_util::sprintf(fmt, args...)` (inline 500-char buffer, enum promotion) |
| Format ranges / MAC bytes | `fmt::format(FMT_COMPILE("{:02X}"), fmt::join(mac, mac + 6, ":"))` |

All helpers live in [`Hardware/HUB/include/Utilities/modern_format.h`](../HUB/include/Utilities/modern_format.h); opt-in Arduino `String`/`IPAddress` formatters and `StringAppender` live in [`fmt_arduino.h`](../HUB/include/Utilities/fmt_arduino.h).

## Gotchas (embedded-specific)

- **Byte-sized integers:** `fmt::format("{}", uint8_t{7})` prints a character, not `"7"`. Use **`{:d}`** for every `int8_t`/`uint8_t` value (numeric IDs, channels, IP octets). `{:d}` is safe for *all* integral types, including `long`/`unsigned long`, and is what the migrated `*F` log macros use for former `%d`/`%u`/`%ld`/`%lu` placeholders.
- **JSON braces:** literal `{` and `}` must be doubled in `{}` format strings (`FMT_COMPILE("{{\"status\":\"online\"}}")`). A missing escape fails at compile time.
- **Arduino macro collisions:** Arduino-ESP32 defines `F(x)` for PROGMEM strings (collides with fmt 9.1.0's `template <typename F> normalize(...)` in `format.h`) plus `min()`/`max()` macros (collide with STL headers). `Utilities/modern_format.h` includes the C++ standard headers first, then `<Arduino.h>` (so the `Serial` macro exists before `serialPrintf`'s template body), and temporarily hides `F`/`min`/`max` with `#pragma push_macro` / `#undef` while parsing `{fmt}` headers, restoring them afterwards. **Always include `modern_format.h` (or `logging.h`) rather than `<fmt/*.h>` directly** in Arduino builds.
- **Compile-time checking:** requires a string literal or `FMT_STRING(...)` / `FMT_COMPILE(...)`. A bare `const char*` format disables checking; pass truly dynamic formats through `uniuno::fmt_util::sprintf` / `fmt::runtime(...)`.
- **`FMT_COMPILE` on C++14:** ESP32 Arduino Core v2 builds with `-std=gnu++14`, where `FMT_COMPILE` is an alias of `FMT_STRING` (compile-time validation, runtime parsing). Core v3 and ESP8266 (`gnu++17`) get full compile-time format compilation — no runtime parser in Flash.
- **`-fno-exceptions` builds:** `FMT_EXCEPTIONS` is auto-disabled; format errors assert instead of throwing. Keep checked literals paired with correctly typed arguments.
- **Static RAM / Flash footprint:** `modern_format.h` defines `FMT_STATIC_THOUSANDS_SEPARATOR ','` (overridable) before `{fmt}` headers. Without it, fmt 9.1.0 includes `<locale>`, which pulls in `std::locale`/`std::numpunct` global objects and locale facets into statically linked ESP32 firmwares (~4–8 KB `.data + .bss`, hundreds of KB Flash). The firmware does not use localized (`{:L}`) formatting, so this removes the entire locale machinery.
- **Zero-heap hot paths:** `emitMsg`, `emitFmt`, `serialPrintf` and `printf_bounded` format into a fixed inline stack buffer (`ACHAEMENID_LOG_LINE_BUF_SIZE`, 256 B) via `fmt::format_to_n` / `fmt::basic_memory_buffer` + `fmt::detail::vprintf`, then emit one `Serial.write(data, len)` call. Never route hot-path formatting through `fmt::format` / `fmt::sprintf` (both return `std::string` and allocate on the heap); reserve `fmt_util::sprintf` for cold, dynamic-length callers such as OTA reply builders.
- **Null pointers:** `uniuno::fmt_util::sprintf` and `emitFmt` normalize null `const char*`/`char*` arguments to `"(null)"` (matching printf); direct `fmt::format` calls still require guarding nullable C strings.
- **Enums:** `uniuno::fmt_util::sprintf` (and `emitFmt`) promote enums to their underlying integer automatically, so scoped enums work in both `%`-style and `{}`-style calls.
- **Non-NUL-terminated views:** for zero-copy ring/WebSocket buffers, wrap with `fmt::string_view(data, len)` instead of `%s` to avoid buffer overreads.
- **Do not edit** `Hardware/HUB/include/fmt/*.h` directly; upgrade the vendored distribution as a unit and update this document.

## Verification without PlatformIO

The vendored headers can be syntax/behavior checked with a host C++ compiler:

```bash
g++ -std=gnu++14 -DFMT_HEADER_ONLY=1 -fno-exceptions -I Hardware/HUB/include /tmp/smoke.cpp
g++ -std=gnu++17 -DFMT_HEADER_ONLY=1 -fno-exceptions -I Hardware/HUB/include /tmp/smoke.cpp
```

Firmware builds and `bash ./tools/cpp.sh format:check|lint` run per [`Hardware/AGENTS.md`](../AGENTS.md) when the PlatformIO/clang toolchains are available.
