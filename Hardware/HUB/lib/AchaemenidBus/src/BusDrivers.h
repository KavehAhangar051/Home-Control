/**
 * @file BusDrivers.h
 * @brief Non-blocking low-level hardware bus adapters for UART, I2C, and SPI on ESP32.
 *
 * Allocates RX scratch buffers only for active UART buses to keep SRAM footprint minimal.
 */

#ifndef ACHAEMENID_BUS_DRIVERS_H
#define ACHAEMENID_BUS_DRIVERS_H

#include "BusTypes.h"

namespace uniuno {
namespace bus {

struct BusDriverSlot {
  void* hwHandle = nullptr;     // HardwareSerial* / TwoWire* / SPIClass*
  uint8_t* rxAccum = nullptr;   // Allocated only for active UART buses (PSRAM-preferred or compact DRAM)
  uint16_t rxAccumLen = 0;
  uint16_t rxTargetLen = 0;     // Fixed-length or StartEnd helper
  uint32_t lastRxByteMs = 0;    // IdleTimeout frame boundary tracker
  uint32_t lastPollMs = 0;      // Master polling schedule for I2C/SPI
  uint8_t uartUnit = 0xFFU;     // 1=Serial1, 2=Serial2
  uint8_t i2cUnit = 0xFFU;      // 0=Wire, 1=Wire1
  uint8_t spiUnit = 0xFFU;      // 0=HSPI/FSPI
  uint8_t startByte = 0;
  uint8_t endByte = 0;
  bool inStartEndFrame = false;
  bool initialized = false;
};

using FrameReadyCallback = void (*)(void* ctx, uint8_t busSlotIdx, const uint8_t* frame, uint16_t len);

class BusHardwareDrivers {
public:
  static bool initBus(BusDriverSlot& slot, const BusConfig& cfg, uint8_t uartIdx, uint8_t i2cIdx, uint8_t spiIdx);
  static void deinitBus(BusDriverSlot& slot, const BusConfig& cfg);

  static bool write(BusDriverSlot& slot, const BusConfig& cfg, BusCodeEncoding encoding, uint8_t targetAddr,
                    uint8_t regAddr, const uint8_t* data, uint16_t len);

  static bool readI2cReg(BusDriverSlot& slot, const BusConfig& cfg, uint8_t targetAddr, uint8_t regAddr,
                         uint8_t readLen, uint8_t* outBuf, uint16_t& outLen);

  static bool transferSpi(BusDriverSlot& slot, const BusConfig& cfg, const uint8_t* txData, uint16_t txLen,
                          uint8_t* rxBuf, uint16_t& outLen);

  static uint16_t pollUart(BusDriverSlot& slot, const BusConfig& cfg, uint8_t slotIdx, uint32_t nowMs,
                           FrameReadyCallback cb, void* ctx, uint16_t byteBudget = 64U);
};

} // namespace bus
} // namespace uniuno

#endif // ACHAEMENID_BUS_DRIVERS_H

