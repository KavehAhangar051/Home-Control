# {fmt} 9.1.0 (minimal header-only distribution)

Vendored from [fmtlib/fmt](https://github.com/fmtlib/fmt) tag `9.1.0` (MIT, see `LICENSE.rst`) using the library's documented minimum configuration:

- `core.h` — `fmt::format`, `fmt::format_to_n`, `fmt::format_string`, `fmt::runtime`, `FMT_STRING`.
- `format.h` + `format-inl.h` — formatting implementation and `fmt::basic_memory_buffer` (500-char inline buffer).
- `printf.h` — safe `fmt::sprintf`/`fmt::snprintf`/`fmt::printf` compatibility API.

Enabled with `-D FMT_HEADER_ONLY=1` in `Hardware/HUB/platformio.ini`, the root `platformio.ini`, and `Hardware/HUB/firmware/src/CMakeLists.txt`. No external dependencies; supports C++11/14/17 and `-fno-exceptions`.

Prefer `fmt::format` / `fmt::format_to_n` with compile-time checked format strings for new code, and `uniuno::fmt_util::format_bounded` for bounded stack buffers. See `Hardware/docs/MODERN-FORMATTING.md`.
