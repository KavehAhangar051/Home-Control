#include "BusIrDriver.h"
#include <Optimization/PsramAlloc.h>
#include <Utilities/logging.h>
#include <cstring>

#if defined(ESP32)
#include <esp_heap_caps.h>
#include <esp_idf_version.h>
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
#define ACHAEMENID_HAS_RMT_V2 1
#include <driver/rmt_encoder.h>
#include <driver/rmt_rx.h>
#include <driver/rmt_tx.h>
#endif
#endif

namespace uniuno {
namespace bus {

#if defined(ACHAEMENID_HAS_RMT_V2)
namespace {

constexpr uint32_t kIrResolutionHz = 1000000UL; // 1 tick = 1 us
constexpr size_t kIrMaxSymbols = 64U;
constexpr size_t kIrTxMaxSymbols = 128U;
constexpr uint32_t kIrMinPulseNs = 1250UL;
constexpr uint32_t kIrMaxPulseNs = 12000000UL; // 12 ms idle ends frame

// Standard NEC timing (microseconds)
constexpr uint16_t kNecHdrMark = 9000U;
constexpr uint16_t kNecHdrSpace = 4500U;
constexpr uint16_t kNecBitMark = 560U;
constexpr uint16_t kNecOneSpace = 1690U;
constexpr uint16_t kNecZeroSpace = 560U;

bool inRangeUs(uint32_t value, uint32_t target, uint32_t tol) noexcept {
  return value + tol >= target && value <= target + tol;
}

rmt_symbol_word_t makeSymbol(uint16_t d0, uint16_t l0, uint16_t d1, uint16_t l1) noexcept {
  rmt_symbol_word_t s{};
  s.duration0 = d0;
  s.level0 = l0;
  s.duration1 = d1;
  s.level1 = l1;
  return s;
}

IRAM_ATTR bool onRmtRxDone(rmt_channel_handle_t, const rmt_rx_done_event_data_t* edata, void* userData) {
  auto* st = static_cast<BusIrState*>(userData);
  if (st != nullptr && edata != nullptr) {
    st->rxSymbolCount = edata->num_symbols;
    st->rxDone.store(true, std::memory_order_release);
  }
  return false;
}

void armReceive(BusIrState* st) {
  if (st == nullptr || !st->hasRx || st->rxChannel == nullptr || st->rxSymbols == nullptr) {
    return;
  }
  rmt_receive_config_t cfg{};
  cfg.signal_range_min_ns = kIrMinPulseNs;
  cfg.signal_range_max_ns = kIrMaxPulseNs;
  (void)rmt_receive(static_cast<rmt_channel_handle_t>(st->rxChannel), st->rxSymbols,
                    kIrMaxSymbols * sizeof(rmt_symbol_word_t), &cfg);
}

bool tryDecodeNec(const rmt_symbol_word_t* syms, size_t count, uint8_t out4[4]) noexcept {
  if (count < 34U) {
    return false;
  }
  // VS1838B/TSOP38238 are active-LOW; support both polarities cleanly.
  const uint32_t hdrMark = syms[0].duration0;
  const uint32_t hdrSpace = syms[0].duration1;
  if (!inRangeUs(hdrMark, kNecHdrMark, 2200U) || !inRangeUs(hdrSpace, kNecHdrSpace, 1200U)) {
    return false;
  }

  uint32_t value = 0U;
  for (size_t i = 0U; i < 32U; ++i) {
    const rmt_symbol_word_t& bit = syms[1U + i];
    if (!inRangeUs(bit.duration0, kNecBitMark, 260U)) {
      return false;
    }
    value <<= 1U;
    if (inRangeUs(bit.duration1, kNecOneSpace, 450U)) {
      value |= 1U;
    } else if (!inRangeUs(bit.duration1, kNecZeroSpace, 260U)) {
      return false;
    }
  }

  out4[0] = static_cast<uint8_t>((value >> 24) & 0xFFU);
  out4[1] = static_cast<uint8_t>((value >> 16) & 0xFFU);
  out4[2] = static_cast<uint8_t>((value >> 8) & 0xFFU);
  out4[3] = static_cast<uint8_t>(value & 0xFFU);
  return true;
}

size_t encodeRawDurations(const rmt_symbol_word_t* syms, size_t symCount, uint8_t* outBuf, uint16_t maxLen) noexcept {
  size_t outPos = 0U;
  for (size_t i = 0U; i < symCount; ++i) {
    const uint16_t pair[2] = {static_cast<uint16_t>(syms[i].duration0), static_cast<uint16_t>(syms[i].duration1)};
    for (uint8_t k = 0U; k < 2U; ++k) {
      if (pair[k] == 0U) {
        continue;
      }
      if (outPos + 2U > maxLen) {
        return outPos;
      }
      outBuf[outPos++] = static_cast<uint8_t>(pair[k] & 0xFFU);
      outBuf[outPos++] = static_cast<uint8_t>((pair[k] >> 8) & 0xFFU);
    }
  }
  return outPos;
}

} // namespace
#endif

BusIrState* BusIrDriver::init(int8_t rxPin, int8_t txPin, uint32_t carrierHz) {
#if defined(ACHAEMENID_HAS_RMT_V2)
  if (rxPin < 0 && txPin < 0) {
    return nullptr;
  }
  auto* st = new (std::nothrow) BusIrState();
  if (st == nullptr) {
    return nullptr;
  }
  st->carrierHz = (carrierHz >= 20000U && carrierHz <= 60000U) ? carrierHz : 38000U;

  if (txPin >= 0) {
    rmt_tx_channel_config_t txCfg{};
    txCfg.gpio_num = static_cast<gpio_num_t>(txPin);
    txCfg.clk_src = RMT_CLK_SRC_DEFAULT;
    txCfg.resolution_hz = kIrResolutionHz;
    txCfg.mem_block_symbols = kIrMaxSymbols;
    txCfg.trans_queue_depth = 2;

    rmt_channel_handle_t txChan = nullptr;
    if (rmt_new_tx_channel(&txCfg, &txChan) == ESP_OK) {
      rmt_carrier_config_t carrier{};
      carrier.frequency_hz = st->carrierHz;
      carrier.duty_cycle = 0.33f;
      carrier.flags.polarity_active_low = false;
      (void)rmt_apply_carrier(txChan, &carrier);

      rmt_copy_encoder_config_t encCfg{};
      rmt_encoder_handle_t copyEnc = nullptr;
      if (rmt_new_copy_encoder(&encCfg, &copyEnc) == ESP_OK && rmt_enable(txChan) == ESP_OK) {
        st->txSymbols = psramPreferMalloc(kIrTxMaxSymbols * sizeof(rmt_symbol_word_t));
        st->txChannel = txChan;
        st->copyEncoder = copyEnc;
        st->hasTx = (st->txSymbols != nullptr);
      } else {
        if (copyEnc != nullptr) (void)rmt_del_encoder(copyEnc);
        (void)rmt_del_channel(txChan);
      }
    }
  }

  if (rxPin >= 0) {
    st->rxSymbols = heap_caps_malloc(kIrMaxSymbols * sizeof(rmt_symbol_word_t), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (st->rxSymbols != nullptr) {
      rmt_rx_channel_config_t rxCfg{};
      rxCfg.gpio_num = static_cast<gpio_num_t>(rxPin);
      rxCfg.clk_src = RMT_CLK_SRC_DEFAULT;
      rxCfg.resolution_hz = kIrResolutionHz;
      rxCfg.mem_block_symbols = kIrMaxSymbols;

      rmt_channel_handle_t rxChan = nullptr;
      if (rmt_new_rx_channel(&rxCfg, &rxChan) == ESP_OK) {
        rmt_rx_event_callbacks_t cbs{};
        cbs.on_recv_done = &onRmtRxDone;
        if (rmt_rx_register_event_callbacks(rxChan, &cbs, st) == ESP_OK && rmt_enable(rxChan) == ESP_OK) {
          st->rxChannel = rxChan;
          st->hasRx = true;
          armReceive(st);
        } else {
          (void)rmt_del_channel(rxChan);
        }
      }
    }
  }

  if (!st->hasRx && !st->hasTx) {
    deinit(st);
    return nullptr;
  }

  INFOF(FMT_COMPILE("[Bus] IR RMT ready (rx={:d} tx={:d} carrier={:d} Hz)"), rxPin, txPin,
        static_cast<unsigned long>(st->carrierHz));
  return st;
#else
  (void)rxPin;
  (void)txPin;
  (void)carrierHz;
  return nullptr;
#endif
}

void BusIrDriver::deinit(BusIrState* state) {
  if (state == nullptr) {
    return;
  }
#if defined(ACHAEMENID_HAS_RMT_V2)
  if (state->rxChannel != nullptr) {
    (void)rmt_disable(static_cast<rmt_channel_handle_t>(state->rxChannel));
    (void)rmt_del_channel(static_cast<rmt_channel_handle_t>(state->rxChannel));
  }
  if (state->txChannel != nullptr) {
    (void)rmt_disable(static_cast<rmt_channel_handle_t>(state->txChannel));
    (void)rmt_del_channel(static_cast<rmt_channel_handle_t>(state->txChannel));
  }
  if (state->copyEncoder != nullptr) {
    (void)rmt_del_encoder(static_cast<rmt_encoder_handle_t>(state->copyEncoder));
  }
  if (state->rxSymbols != nullptr) {
    heap_caps_free(state->rxSymbols);
  }
  if (state->txSymbols != nullptr) {
    psramFree(state->txSymbols);
  }
#endif
  delete state;
}

bool BusIrDriver::transmit(BusIrState* state, BusCodeEncoding encoding, const uint8_t* data, uint16_t len) {
#if defined(ACHAEMENID_HAS_RMT_V2)
  if (state == nullptr || !state->hasTx || data == nullptr || len == 0U || state->txSymbols == nullptr) {
    return false;
  }
  auto* syms = static_cast<rmt_symbol_word_t*>(state->txSymbols);
  size_t symCount = 0U;

  if (encoding == BusCodeEncoding::IrNec) {
    if (len < 4U) {
      return false;
    }
    const uint32_t code = (static_cast<uint32_t>(data[0]) << 24) | (static_cast<uint32_t>(data[1]) << 16) |
                          (static_cast<uint32_t>(data[2]) << 8) | static_cast<uint32_t>(data[3]);
    syms[symCount++] = makeSymbol(kNecHdrMark, 1U, kNecHdrSpace, 0U);
    for (int bit = 31; bit >= 0; --bit) {
      const bool one = ((code >> bit) & 1U) != 0U;
      syms[symCount++] = makeSymbol(kNecBitMark, 1U, one ? kNecOneSpace : kNecZeroSpace, 0U);
    }
    syms[symCount++] = makeSymbol(kNecBitMark, 1U, 0U, 0U);
  } else {
    // IrRaw: pairs of uint16_t LE microsecond durations [mark, space, mark, space, ...]
    const size_t durCount = len / 2U;
    for (size_t i = 0U; i < durCount && symCount < kIrTxMaxSymbols; i += 2U) {
      const uint16_t d0 = static_cast<uint16_t>(data[i * 2U]) | (static_cast<uint16_t>(data[i * 2U + 1U]) << 8);
      uint16_t d1 = 0U;
      if (i + 1U < durCount) {
        d1 = static_cast<uint16_t>(data[(i + 1U) * 2U]) | (static_cast<uint16_t>(data[(i + 1U) * 2U + 1U]) << 8);
      }
      syms[symCount++] = makeSymbol(d0, 1U, d1, 0U);
    }
  }

  if (symCount == 0U) {
    return false;
  }

  rmt_transmit_config_t txCfg{};
  txCfg.loop_count = 0;
  return rmt_transmit(static_cast<rmt_channel_handle_t>(state->txChannel),
                      static_cast<rmt_encoder_handle_t>(state->copyEncoder), syms,
                      symCount * sizeof(rmt_symbol_word_t), &txCfg) == ESP_OK;
#else
  (void)state;
  (void)encoding;
  (void)data;
  (void)len;
  return false;
#endif
}

bool BusIrDriver::pollRx(BusIrState* state, uint8_t* outBuf, uint16_t maxLen, uint16_t& outLen,
                         BusCodeEncoding& outEncoding) {
  outLen = 0U;
#if defined(ACHAEMENID_HAS_RMT_V2)
  if (state == nullptr || !state->hasRx || !state->rxDone.exchange(false, std::memory_order_acquire)) {
    return false;
  }
  const auto* syms = static_cast<const rmt_symbol_word_t*>(state->rxSymbols);
  const size_t count = state->rxSymbolCount;
  bool valid = false;

  if (maxLen >= 4U && tryDecodeNec(syms, count, outBuf)) {
    outLen = 4U;
    outEncoding = BusCodeEncoding::IrNec;
    valid = true;
  } else if (count >= 4U && maxLen >= 8U) {
    outLen = static_cast<uint16_t>(encodeRawDurations(syms, count, outBuf, maxLen));
    outEncoding = BusCodeEncoding::IrRaw;
    valid = (outLen >= 8U);
  }

  armReceive(state);
  return valid;
#else
  (void)state;
  (void)outBuf;
  (void)maxLen;
  (void)outEncoding;
  return false;
#endif
}

} // namespace bus
} // namespace uniuno

