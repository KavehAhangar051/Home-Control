---
name: fmt-modern-formatting
description: Use when writing or reviewing C++ string formatting in Home-Control firmware (ESP32, ESP8266, native, ESP-IDF), replacing printf/sprintf/vsnprintf, or working with the vendored fmtlib/fmt headers.
license: MIT
metadata:
  source: "fmtlib/fmt"
  version: "9.1.0"
---

# Modern C++ formatting — {fmt} in Home-Control

Based on [fmtlib/fmt](https://github.com/fmtlib/fmt) ("A modern formatting library"), vendored as a minimal header-only distribution (9.1.0) in [Hardware/HUB/include/fmt](../../../../Hardware/HUB/include/fmt/README.md). Canonical hardware rules remain [Hardware/AGENTS.md](../../../../Hardware/AGENTS.md) and [parent AGENTS.md](../../../../AGENTS.md).

## Core rules

- Prefer `fmt::format` with `{}` placeholders and a compile-time literal or `FMT_STRING(...)` for new formatted strings; mismatches become compile-time errors.
- Use `uniuno::fmt_util::format_bounded` from [modern_format.h](../../../../Hardware/HUB/include/Utilities/modern_format.h) whenever writing into a fixed-size stack buffer; it null-terminates and returns the would-be length so truncation is visible.
- Existing `%`-style `*F` log macros are routed through `fmt::sprintf` in [logging.h](../../../../Hardware/HUB/include/Utilities/logging.h) (safe printf API with 500-char inline buffer); do not reintroduce `vsnprintf`, `sprintf`, or `String` concatenation chains in new code.
- All build targets must keep `-D FMT_HEADER_ONLY=1` and the `Hardware/HUB/include` include path. See [Modern formatting guide](../../../../Hardware/docs/MODERN-FORMATTING.md).

## Gotchas

- `uint8_t` / `char` values format as characters with `{}`; use `{:d}` or `static_cast<unsigned>(value)` for numeric IDs and channels.
- Runtime format strings opt out of compile-time checks; pass them explicitly via `fmt::runtime(...)` only when unavoidable.
- With `-fno-exceptions`, `FMT_EXCEPTIONS` is disabled and invalid format strings assert rather than throw.
- Guard nullable `const char*` values before passing them to `{}`.
- Never edit vendored `Hardware/HUB/include/fmt/*.h` files in place; upgrade the distribution as a unit.
