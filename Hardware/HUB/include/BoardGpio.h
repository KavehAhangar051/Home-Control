#pragma once

#ifdef ESP32
#include <sdkconfig.h>
#endif

namespace uniuno {

// Check physical pins only when binding hardware, not when decoding stored or remote pin numbers.
constexpr bool isBoardGpioAvailable(int pin) {
#if defined(CONFIG_IDF_TARGET_ESP32S3)
  // N16R8: GPIO22..25 do not exist; GPIO26..37 carry flash and octal PSRAM.
  return (pin >= 0 && pin <= 21) || (pin >= 38 && pin <= 48);
#else
  return pin >= 0 && pin <= 39;
#endif
}

} // namespace uniuno
