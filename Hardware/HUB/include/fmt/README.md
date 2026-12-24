# {fmt} 9.1.0 (minimal header-only distribution)

Vendored from [fmtlib/fmt](https://github.com/fmtlib/fmt) tag `9.1.0` (MIT, see `LICENSE.rst`) using the library's documented header-only option:

- `core.h` — `fmt::format`, `fmt::format_to_n`, `fmt::format_string`, `fmt::runtime`, `FMT_STRING`.
- `format.h` + `format-inl.h` — formatting implementation, `fmt::join`, `fmt::basic_memory_buffer` (500-char inline buffer).
- `compile.h` — `FMT_COMPILE` compile-time format-string compilation (on C++17 targets: zero runtime format parsing; on C++14 targets: alias of `FMT_STRING` with compile-time validation).
- `printf.h` — safe `fmt::sprintf`/`fmt::snprintf`/`fmt::printf` compatibility API.

Enabled with `-D FMT_HEADER_ONLY=1` in `Hardware/HUB/platformio.ini`, the root `platformio.ini`, `Hardware/AuxNodes/esp8266_01/platformio.ini`, and `Hardware/HUB/firmware/src/CMakeLists.txt`. No external dependencies; supports C++11/14/17 and `-fno-exceptions`.

Prefer `fmt::format(FMT_COMPILE(...))` / `fmt::format_to_n` with compile-time checked format strings, `uniuno::fmt_util::format_bounded` for bounded stack buffers, and `uniuno::fmt_util::sprintf` for legacy `%`-style compatibility. See `Hardware/docs/MODERN-FORMATTING.md`.
