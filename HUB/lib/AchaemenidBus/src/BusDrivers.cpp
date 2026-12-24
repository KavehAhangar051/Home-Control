#include "BusDrivers.h"
#include <Optimization/PsramAlloc.h>
#include <Utilities/logging.h>
#include <cstring>

#ifdef ESP32
#include <Arduino.h>
#include <HardwareSerial.h>
#include <SPI.h>
#include <Wire.h>
#endif

namespace uniuno {
namespace bus {

#ifdef ESP32
namespace {

constexpr uint32_t kUartIdleGapMs = 15UL;
constexpr uint16_t kI2cTimeoutMs = 5U;

HardwareSerial* getUartByIndex(uint8_t idx) {
  if (idx == 0U) return &Serial1;
  if (idx == 1U) return &Serial2;
  return nullptr;
}

TwoWire* getI2cByIndex(uint8_t idx) {
  if (idx == 0U) return &Wire;
#if SOC_I2C_NUM > 1
  if (idx == 1U) return &Wire1;
#endif
  return nullptr;
}

SPIClass* getSpiByIndex(uint8_t idx) {
  if (idx == 0U) return &SPI;
  return nullptr;
}

void emitAndReset(BusDriverSlot& slot, uint8_t slotIdx, FrameReadyCallback cb, void* ctx) {
  if (slot.rxAccumLen > 0U && cb != nullptr) {
    cb(ctx, slotIdx, slot.rxAccum, slot.rxAccumLen);
  }
  slot.rxAccumLen = 0U;
  slot.inStartEndFrame = false;
}

} // namespace
#endif

bool BusHardwareDrivers::initBus(BusDriverSlot& slot, const BusConfig& cfg, uint8_t uartIdx, uint8_t i2cIdx,
                                 uint8_t spiIdx) {
  deinitBus(slot, cfg);
#ifdef ESP32
  if (!cfg.enabled()) {
    return false;
  }

  if (cfg.kind == BusKind::Uart) {
    HardwareSerial* serial = getUartByIndex(uartIdx);
    const int8_t rxPin = cfg.pins[0];
    const int8_t txPin = cfg.pins[1];
    if (serial == nullptr || rxPin < 0 || txPin < 0 || cfg.param == 0U) {
      return false;
    }
    if (slot.rxAccum == nullptr) {
      slot.rxAccum = static_cast<uint8_t*>(psramPreferMalloc(ACHAEMENID_BUS_MAX_FRAME_BYTES));
      if (slot.rxAccum == nullptr) {
        return false;
      }
    }
    serial->setRxBufferSize(ACHAEMENID_BUS_UART_RX_BUF);
    serial->begin(cfg.param, SERIAL_8N1, rxPin, txPin);
    slot.hwHandle = serial;
    slot.uartUnit = uartIdx;
    slot.rxAccumLen = 0U;
    slot.inStartEndFrame = false;
    slot.initialized = true;
    INFOF(FMT_COMPILE("[Bus] UART{:d} started (rx={:d} tx={:d} baud={:d} mode={:d})"),
          static_cast<unsigned>(uartIdx + 1U), rxPin, txPin, static_cast<unsigned long>(cfg.param),
          static_cast<unsigned>(cfg.uartFrameMode()));
    return true;
  }

  if (cfg.kind == BusKind::I2c) {
    TwoWire* wire = getI2cByIndex(i2cIdx);
    const int8_t sdaPin = cfg.pins[0];
    const int8_t sclPin = cfg.pins[1];
    if (wire == nullptr || sdaPin < 0 || sclPin < 0) {
      return false;
    }
    const uint32_t clockHz = (cfg.param >= 10000U) ? cfg.param : 100000U;
    if (!wire->begin(sdaPin, sclPin, clockHz)) {
      return false;
    }
    wire->setTimeOut(kI2cTimeoutMs);
    slot.hwHandle = wire;
    slot.i2cUnit = i2cIdx;
    slot.initialized = true;
    INFOF(FMT_COMPILE("[Bus] I2C{:d} started (sda={:d} scl={:d} hz={:d})"), static_cast<unsigned>(i2cIdx), sdaPin,
          sclPin, static_cast<unsigned long>(clockHz));
    return true;
  }

  if (cfg.kind == BusKind::Spi) {
    SPIClass* spi = getSpiByIndex(spiIdx);
    const int8_t sclk = cfg.pins[0];
    const int8_t miso = cfg.pins[1];
    const int8_t mosi = cfg.pins[2];
    const int8_t cs = cfg.pins[3];
    if (spi == nullptr || sclk < 0 || mosi < 0) {
      return false;
    }
    if (cs >= 0) {
      pinMode(cs, OUTPUT);
      digitalWrite(cs, HIGH);
    }
    spi->begin(sclk, miso, mosi, cs);
    slot.hwHandle = spi;
    slot.spiUnit = spiIdx;
    slot.initialized = true;
    INFOF(FMT_COMPILE("[Bus] SPI{:d} started (sclk={:d} miso={:d} mosi={:d} cs={:d} hz={:d})"),
          static_cast<unsigned>(spiIdx), sclk, miso, mosi, cs,
          static_cast<unsigned long>(cfg.param > 0U ? cfg.param : 1000000U));
    return true;
  }
#else
  (void)slot;
  (void)cfg;
  (void)uartIdx;
  (void)i2cIdx;
  (void)spiIdx;
#endif
  return false;
}

void BusHardwareDrivers::deinitBus(BusDriverSlot& slot, const BusConfig& cfg) {
#ifdef ESP32
  if (slot.initialized && slot.hwHandle != nullptr) {
    if (cfg.kind == BusKind::Uart) {
      static_cast<HardwareSerial*>(slot.hwHandle)->end();
    } else if (cfg.kind == BusKind::I2c) {
      static_cast<TwoWire*>(slot.hwHandle)->end();
    } else if (cfg.kind == BusKind::Spi) {
      static_cast<SPIClass*>(slot.hwHandle)->end();
    }
  }
  if (slot.rxAccum != nullptr) {
    psramFree(slot.rxAccum);
    slot.rxAccum = nullptr;
  }
#else
  (void)cfg;
#endif
  slot = BusDriverSlot{};
}

bool BusHardwareDrivers::write(BusDriverSlot& slot, const BusConfig& cfg, BusCodeEncoding encoding, uint8_t targetAddr,
                               uint8_t regAddr, const uint8_t* data, uint16_t len) {
#ifdef ESP32
  if (UNLIKELY(!slot.initialized || slot.hwHandle == nullptr)) {
    return false;
  }

  if (cfg.kind == BusKind::Uart) {
    HardwareSerial* serial = static_cast<HardwareSerial*>(slot.hwHandle);
    if (len == 0U || data == nullptr) {
      return false;
    }
    const size_t written = serial->write(data, len);
    return written == len;
  }

  if (cfg.kind == BusKind::I2c) {
    TwoWire* wire = static_cast<TwoWire*>(slot.hwHandle);
    wire->beginTransmission(targetAddr);
    if (encoding == BusCodeEncoding::I2cReg) {
      wire->write(regAddr);
    }
    if (len > 0U && data != nullptr) {
      wire->write(data, len);
    }
    return wire->endTransmission(true) == 0U;
  }

  if (cfg.kind == BusKind::Spi) {
    uint8_t dummy[ACHAEMENID_BUS_MAX_FRAME_BYTES];
    uint16_t rxLen = 0U;
    return transferSpi(slot, cfg, data, len, dummy, rxLen);
  }
#else
  (void)slot;
  (void)cfg;
  (void)encoding;
  (void)targetAddr;
  (void)regAddr;
  (void)data;
  (void)len;
#endif
  return false;
}

bool BusHardwareDrivers::readI2cReg(BusDriverSlot& slot, const BusConfig& cfg, uint8_t targetAddr, uint8_t regAddr,
                                    uint8_t readLen, uint8_t* outBuf, uint16_t& outLen) {
  outLen = 0U;
#ifdef ESP32
  if (UNLIKELY(!slot.initialized || slot.hwHandle == nullptr || cfg.kind != BusKind::I2c || outBuf == nullptr ||
               readLen == 0U || readLen > ACHAEMENID_BUS_MAX_FRAME_BYTES)) {
    return false;
  }
  TwoWire* wire = static_cast<TwoWire*>(slot.hwHandle);
  wire->beginTransmission(targetAddr);
  wire->write(regAddr);
  if (wire->endTransmission(false) != 0U) {
    return false;
  }
  const size_t got = wire->requestFrom(static_cast<int>(targetAddr), static_cast<int>(readLen), static_cast<int>(true));
  if (got == 0U) {
    return false;
  }
  uint16_t idx = 0U;
  while (wire->available() > 0 && idx < readLen) {
    outBuf[idx++] = static_cast<uint8_t>(wire->read());
  }
  outLen = idx;
  return idx > 0U;
#else
  (void)slot;
  (void)cfg;
  (void)targetAddr;
  (void)regAddr;
  (void)readLen;
  (void)outBuf;
  return false;
#endif
}

bool BusHardwareDrivers::transferSpi(BusDriverSlot& slot, const BusConfig& cfg, const uint8_t* txData, uint16_t txLen,
                                     uint8_t* rxBuf, uint16_t& outLen) {
  outLen = 0U;
#ifdef ESP32
  if (UNLIKELY(!slot.initialized || slot.hwHandle == nullptr || cfg.kind != BusKind::Spi ||
               txLen > ACHAEMENID_BUS_MAX_FRAME_BYTES || txLen == 0U)) {
    return false;
  }
  SPIClass* spi = static_cast<SPIClass*>(slot.hwHandle);
  const uint32_t clockHz = (cfg.param >= 10000U) ? cfg.param : 1000000U;
  const int8_t csPin = cfg.pins[3];
  spi->beginTransaction(SPISettings(clockHz, MSBFIRST, SPI_MODE0));
  if (csPin >= 0) {
    digitalWrite(csPin, LOW);
  }
  spi->transferBytes(txData, rxBuf, txLen);
  if (csPin >= 0) {
    digitalWrite(csPin, HIGH);
  }
  spi->endTransaction();
  outLen = txLen;
  return true;
#else
  (void)slot;
  (void)cfg;
  (void)txData;
  (void)txLen;
  (void)rxBuf;
  return false;
#endif
}

uint16_t BusHardwareDrivers::pollUart(BusDriverSlot& slot, const BusConfig& cfg, uint8_t slotIdx, uint32_t nowMs,
                                      FrameReadyCallback cb, void* ctx, uint16_t byteBudget) {
#ifdef ESP32
  if (UNLIKELY(!slot.initialized || slot.hwHandle == nullptr || slot.rxAccum == nullptr || cfg.kind != BusKind::Uart)) {
    return 0U;
  }
  HardwareSerial* serial = static_cast<HardwareSerial*>(slot.hwHandle);
  const UartFrameMode mode = cfg.uartFrameMode();
  uint16_t consumed = 0U;

  while (serial->available() > 0 && consumed < byteBudget) {
    const int raw = serial->read();
    if (raw < 0) {
      break;
    }
    const uint8_t b = static_cast<uint8_t>(raw);
    slot.lastRxByteMs = nowMs;
    ++consumed;

    if (mode == UartFrameMode::Delimiter) {
      if (b == '\n') {
        if (slot.rxAccumLen > 0U && slot.rxAccum[slot.rxAccumLen - 1U] == '\r') {
          --slot.rxAccumLen;
        }
        emitAndReset(slot, slotIdx, cb, ctx);
        continue;
      }
      if (slot.rxAccumLen < ACHAEMENID_BUS_MAX_FRAME_BYTES) {
        slot.rxAccum[slot.rxAccumLen++] = b;
      } else {
        emitAndReset(slot, slotIdx, cb, ctx);
      }
      continue;
    }

    if (mode == UartFrameMode::StartEnd) {
      if (!slot.inStartEndFrame) {
        if (b == slot.startByte) {
          slot.inStartEndFrame = true;
          slot.rxAccumLen = 0U;
          slot.rxAccum[slot.rxAccumLen++] = b;
        }
        continue;
      }
      if (slot.rxAccumLen < ACHAEMENID_BUS_MAX_FRAME_BYTES) {
        slot.rxAccum[slot.rxAccumLen++] = b;
      }
      if (b == slot.endByte || slot.rxAccumLen >= ACHAEMENID_BUS_MAX_FRAME_BYTES) {
        emitAndReset(slot, slotIdx, cb, ctx);
      }
      continue;
    }

    if (mode == UartFrameMode::FixedLen && slot.rxTargetLen > 0U) {
      if (slot.rxAccumLen < ACHAEMENID_BUS_MAX_FRAME_BYTES) {
        slot.rxAccum[slot.rxAccumLen++] = b;
      }
      if (slot.rxAccumLen >= slot.rxTargetLen || slot.rxAccumLen >= ACHAEMENID_BUS_MAX_FRAME_BYTES) {
        emitAndReset(slot, slotIdx, cb, ctx);
      }
      continue;
    }

    // IdleTimeout mode
    if (slot.rxAccumLen < ACHAEMENID_BUS_MAX_FRAME_BYTES) {
      slot.rxAccum[slot.rxAccumLen++] = b;
    } else {
      emitAndReset(slot, slotIdx, cb, ctx);
    }
  }

  if (mode == UartFrameMode::IdleTimeout && slot.rxAccumLen > 0U && (nowMs - slot.lastRxByteMs) >= kUartIdleGapMs) {
    emitAndReset(slot, slotIdx, cb, ctx);
  }

  return consumed;
#else
  (void)slot;
  (void)cfg;
  (void)slotIdx;
  (void)nowMs;
  (void)cb;
  (void)ctx;
  (void)byteBudget;
  return 0U;
#endif
}

} // namespace bus
} // namespace uniuno

