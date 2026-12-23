/**
 * @file BusIrDriver.h
 * @brief Zero-dependency native ESP32 hardware RMT driver for IR TX/RX (NEC 4-byte + variable-length Raw).
 *
 * Allocates the compact 256-byte RMT RX buffer in internal SRAM only when an IR bus is actively
 * configured (0 bytes overhead when unused). Uses hardware 38 kHz carrier modulation with 0% polling wait.
 */

#ifndef ACHAEMENID_BUS_IR_DRIVER_H
#define ACHAEMENID_BUS_IR_DRIVER_H

#include "BusTypes.h"
#include <atomic>

namespace uniuno {
namespace bus {

struct BusIrState {
  void* txChannel = nullptr;
  void* rxChannel = nullptr;
  void* copyEncoder = nullptr;
  void* rxSymbols = nullptr; // rmt_symbol_word_t[kIrMaxSymbols] (256 B internal SRAM, allocated lazily)
  void* txSymbols = nullptr; // PSRAM-preferred scratch for TX symbols
  size_t rxSymbolCount = 0U;
  std::atomic<bool> rxDone{false};
  uint32_t carrierHz = 38000U;
  bool hasTx = false;
  bool hasRx = false;
};

class BusIrDriver {
public:
  static BusIrState* init(int8_t rxPin, int8_t txPin, uint32_t carrierHz);
  static void deinit(BusIrState* state);

  static bool transmit(BusIrState* state, BusCodeEncoding encoding, const uint8_t* data, uint16_t len);
  static bool pollRx(BusIrState* state, uint8_t* outBuf, uint16_t maxLen, uint16_t& outLen,
                     BusCodeEncoding& outEncoding);
};

} // namespace bus
} // namespace uniuno

#endif // ACHAEMENID_BUS_IR_DRIVER_H

