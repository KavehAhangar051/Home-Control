#include "BusEngine.h"
#include <Optimization/CompilerTraits.h>
#include <Utilities/logging.h>
#include <Utilities/modern_format.h>
#include <algorithm>
#include <cstdio>
#include <cstring>

#ifndef ARDUINO
#include <native/millis.h>
#else
#include <Arduino.h>
#endif

namespace uniuno {
namespace bus {

namespace {

constexpr uint32_t kUartPollIntervalMs = 2UL;
constexpr uint32_t kMinMasterPollMs = 10UL;

} // namespace

BusEngine::BusEngine() = default;

BusEngine::~BusEngine() {
  if (taskHandle_.isValid()) {
    taskHandle_.cancel();
  }
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_BUSES; ++i) {
    if (buses_[i].valid) {
      unbindHardwareSlot(i);
    }
  }
}

void BusEngine::attach(Executor* executor, PinManager* pinManager, Timer* appTimer, IEventDispatcher* eventBus) {
  executor_ = executor;
  runtimeCtx_.pinManager = pinManager;
  runtimeCtx_.appTimer = appTimer;
  runtimeCtx_.eventBus = eventBus;
  runtimeCtx_.engine = this;

  if (executor_ != nullptr) {
    if (taskHandle_.isValid()) {
      taskHandle_.cancel();
    }
    taskHandle_ = executor_->executeRawEventDriven(&BusEngine::taskThunk, this, TaskPriority::Normal);
  }
  updateScheduler();
}

int BusEngine::findBusSlot(uint8_t busId) const noexcept {
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_BUSES; ++i) {
    if (buses_[i].valid && buses_[i].busId == busId) {
      return static_cast<int>(i);
    }
  }
  return -1;
}

int BusEngine::findCodeSlot(uint8_t codeId) const noexcept {
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES; ++i) {
    if (codes_[i].valid && codes_[i].codeId == codeId) {
      return static_cast<int>(i);
    }
  }
  return -1;
}

int BusEngine::findRuleSlot(uint8_t ruleId) const noexcept {
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_RULES; ++i) {
    if (rules_[i].valid && rules_[i].ruleId == ruleId) {
      return static_cast<int>(i);
    }
  }
  return -1;
}

void BusEngine::bindHardwareSlot(size_t slot) {
  if (slot >= ACHAEMENID_BUS_MAX_BUSES || !buses_[slot].enabled()) {
    return;
  }
  BusConfig& cfg = buses_[slot];
  uint8_t uartIdx = 0xFFU;
  uint8_t i2cIdx = 0xFFU;
  uint8_t spiIdx = 0xFFU;

  if (cfg.kind == BusKind::Ir) {
    irStates_[slot] = BusIrDriver::init(cfg.pins[0], cfg.pins[1], cfg.param);
    if (irStates_[slot] != nullptr) {
      drivers_[slot].initialized = true;
    }
    return;
  }

  if (cfg.kind == BusKind::Uart) {
    for (uint8_t u = 0; u < 2U; ++u) {
      if ((uartUnitUsedMask_ & (1U << u)) == 0U) {
        uartIdx = u;
        break;
      }
    }
    if (uartIdx == 0xFFU) {
      WARNINGF(FMT_COMPILE("[Bus] No free hardware UART unit for busId={:d}"), cfg.busId);
      return;
    }
  } else if (cfg.kind == BusKind::I2c) {
    const uint8_t maxI2c = 2U;
    for (uint8_t i = 0; i < maxI2c; ++i) {
      if ((i2cUnitUsedMask_ & (1U << i)) == 0U) {
        i2cIdx = i;
        break;
      }
    }
    if (i2cIdx == 0xFFU) {
      WARNINGF(FMT_COMPILE("[Bus] No free hardware I2C unit for busId={:d}"), cfg.busId);
      return;
    }
  } else if (cfg.kind == BusKind::Spi) {
    if ((spiUnitUsedMask_ & 1U) == 0U) {
      spiIdx = 0U;
    } else {
      WARNINGF(FMT_COMPILE("[Bus] SPI unit already in use for busId={:d}"), cfg.busId);
      return;
    }
  }

  if (BusHardwareDrivers::initBus(drivers_[slot], cfg, uartIdx, i2cIdx, spiIdx)) {
    if (uartIdx != 0xFFU) uartUnitUsedMask_ |= static_cast<uint8_t>(1U << uartIdx);
    if (i2cIdx != 0xFFU) i2cUnitUsedMask_ |= static_cast<uint8_t>(1U << i2cIdx);
    if (spiIdx != 0xFFU) spiUnitUsedMask_ |= static_cast<uint8_t>(1U << spiIdx);
  }
}

void BusEngine::unbindHardwareSlot(size_t slot) {
  if (slot >= ACHAEMENID_BUS_MAX_BUSES) {
    return;
  }
  if (drivers_[slot].uartUnit != 0xFFU) {
    uartUnitUsedMask_ &= static_cast<uint8_t>(~(1U << drivers_[slot].uartUnit));
  }
  if (drivers_[slot].i2cUnit != 0xFFU) {
    i2cUnitUsedMask_ &= static_cast<uint8_t>(~(1U << drivers_[slot].i2cUnit));
  }
  if (drivers_[slot].spiUnit != 0xFFU) {
    spiUnitUsedMask_ &= static_cast<uint8_t>(~(1U << drivers_[slot].spiUnit));
  }
  if (irStates_[slot] != nullptr) {
    BusIrDriver::deinit(irStates_[slot]);
    irStates_[slot] = nullptr;
  }
  BusHardwareDrivers::deinitBus(drivers_[slot], buses_[slot]);
}

bool BusEngine::upsertBus(const BusConfig& cfg, bool notify) {
  if (UNLIKELY(cfg.busId == BUS_ID_INVALID)) {
    return false;
  }
  int slot = findBusSlot(cfg.busId);
  if (slot < 0) {
    for (size_t i = 0; i < ACHAEMENID_BUS_MAX_BUSES; ++i) {
      if (!buses_[i].valid) {
        slot = static_cast<int>(i);
        break;
      }
    }
  }
  if (slot < 0) {
    WARNING("[Bus] Max bus count reached");
    return false;
  }

  unbindHardwareSlot(static_cast<size_t>(slot));
  buses_[slot] = cfg;
  buses_[slot].valid = true;
  bindHardwareSlot(static_cast<size_t>(slot));
  rebuildRuntimeHints();
  updateScheduler();
  if (notify) {
    notifyConfigChanged(1U);
  }
  return true;
}

bool BusEngine::deleteBus(uint8_t busId, bool cascade, bool notify) {
  const int slot = findBusSlot(busId);
  if (slot < 0) {
    return false;
  }
  unbindHardwareSlot(static_cast<size_t>(slot));
  buses_[slot].reset();
  busRxCodeMask_[slot] = 0U;
  busPollCodeMask_[slot] = 0U;

  if (cascade) {
    for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES; ++i) {
      if (codes_[i].valid && codes_[i].busId == busId) {
        const uint8_t cid = codes_[i].codeId;
        deleteCode(cid, false);
      }
    }
    for (size_t i = 0; i < ACHAEMENID_BUS_MAX_RULES; ++i) {
      if (rules_[i].valid && rules_[i].busId == busId) {
        rules_[i].reset();
      }
    }
  }

  rebuildRuntimeHints();
  updateScheduler();
  if (notify) {
    notifyConfigChanged(1U);
  }
  return true;
}

bool BusEngine::upsertCode(const BusCodeMeta& meta, const uint8_t* payload, uint16_t len, bool notify) {
  if (UNLIKELY(meta.codeId == BUS_CODE_ID_INVALID || meta.busId == BUS_ID_INVALID ||
               len > ACHAEMENID_BUS_MAX_FRAME_BYTES)) {
    return false;
  }
  int slot = findCodeSlot(meta.codeId);
  if (slot >= 0) {
    const uint16_t oldOff = codes_[slot].arenaOffset;
    const uint16_t oldLen = codes_[slot].length;
    if (oldLen > 0U) {
      arena_.erase(oldOff, oldLen, [this](uint16_t removedEnd, uint16_t removedLen) {
        for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES; ++i) {
          if (codes_[i].valid && codes_[i].arenaOffset >= removedEnd) {
            codes_[i].arenaOffset = static_cast<uint16_t>(codes_[i].arenaOffset - removedLen);
          }
        }
      });
    }
  } else {
    for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES; ++i) {
      if (!codes_[i].valid) {
        slot = static_cast<int>(i);
        break;
      }
    }
  }
  if (slot < 0) {
    WARNING("[Bus] Max bus code count reached");
    return false;
  }

  uint16_t offset = 0U;
  if (len > 0U && !arena_.append(payload, len, offset)) {
    WARNINGF(FMT_COMPILE("[Bus] Payload arena full ({:d}/{:d} B used)"), static_cast<unsigned>(arena_.usedBytes()),
             static_cast<unsigned>(arena_.capacityBytes()));
    codes_[slot].reset();
    rebuildRuntimeHints();
    return false;
  }

  BusCodeMeta entry = meta;
  entry.arenaOffset = offset;
  entry.length = len;
  entry.firstByte = (len > 0U && payload != nullptr) ? payload[0] : 0U;
  entry.lastByte = (len > 0U && payload != nullptr) ? payload[len - 1U] : 0U;
  entry.hash16 = (len > 0U && payload != nullptr) ? fnv1a16(payload, len) : 0U;
  entry.valid = true;
  codes_[slot] = entry;
  codeLastPollMs_[slot] = 0U;

  rebuildRuntimeHints();
  updateScheduler();
  if (notify) {
    notifyConfigChanged(2U);
  }
  return true;
}

bool BusEngine::deleteCode(uint8_t codeId, bool notify) {
  const int slot = findCodeSlot(codeId);
  if (slot < 0) {
    return false;
  }
  const uint16_t oldOff = codes_[slot].arenaOffset;
  const uint16_t oldLen = codes_[slot].length;
  codes_[slot].reset();
  if (oldLen > 0U) {
    arena_.erase(oldOff, oldLen, [this](uint16_t removedEnd, uint16_t removedLen) {
      for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES; ++i) {
        if (codes_[i].valid && codes_[i].arenaOffset >= removedEnd) {
          codes_[i].arenaOffset = static_cast<uint16_t>(codes_[i].arenaOffset - removedLen);
        }
      }
    });
  }
  rebuildRuntimeHints();
  updateScheduler();
  if (notify) {
    notifyConfigChanged(2U);
  }
  return true;
}

bool BusEngine::upsertRule(const BusRuleEntry& rule, bool notify) {
  if (UNLIKELY(rule.ruleId == BUS_RULE_ID_INVALID || rule.busId == BUS_ID_INVALID ||
               rule.codeId == BUS_CODE_ID_INVALID || rule.conditionCount > MAX_RULE_CONDITIONS_PER_ACTION)) {
    return false;
  }
  int slot = findRuleSlot(rule.ruleId);
  if (slot < 0) {
    for (size_t i = 0; i < ACHAEMENID_BUS_MAX_RULES; ++i) {
      if (!rules_[i].valid) {
        slot = static_cast<int>(i);
        break;
      }
    }
  }
  if (slot < 0) {
    WARNING("[Bus] Max bus rule count reached");
    return false;
  }
  rules_[slot] = rule;
  rules_[slot].valid = true;
  if (notify) {
    notifyConfigChanged(3U);
  }
  return true;
}

bool BusEngine::deleteRule(uint8_t ruleId, bool notify) {
  const int slot = findRuleSlot(ruleId);
  if (slot < 0) {
    return false;
  }
  rules_[slot].reset();
  if (notify) {
    notifyConfigChanged(3U);
  }
  return true;
}

bool BusEngine::enqueueSendCode(uint8_t busId, uint8_t codeId) {
  if (UNLIKELY(txQueue_.full() || findBusSlot(busId) < 0 || findCodeSlot(codeId) < 0)) {
    return false;
  }
  txQueue_.emplace(BusTxRequest{busId, codeId});
  if (taskHandle_.isValid()) {
    taskHandle_.wake();
  }
  return true;
}

bool BusEngine::sendRawImmediate(uint8_t busId, BusCodeEncoding encoding, uint8_t targetAddr, uint8_t regAddr,
                                 const uint8_t* payload, uint16_t len) {
  const int bSlot = findBusSlot(busId);
  if (UNLIKELY(bSlot < 0 || len > ACHAEMENID_BUS_MAX_FRAME_BYTES)) {
    return false;
  }
  if (buses_[bSlot].kind == BusKind::Ir) {
    return BusIrDriver::transmit(irStates_[bSlot], encoding, payload, len);
  }
  return BusHardwareDrivers::write(drivers_[bSlot], buses_[bSlot], encoding, targetAddr, regAddr, payload, len);
}

const BusConfig* BusEngine::getBusById(uint8_t busId) const noexcept {
  const int slot = findBusSlot(busId);
  return (slot >= 0) ? &buses_[slot] : nullptr;
}

const BusConfig* BusEngine::getBusBySlot(size_t slot) const noexcept {
  return (slot < ACHAEMENID_BUS_MAX_BUSES && buses_[slot].valid) ? &buses_[slot] : nullptr;
}

const BusCodeMeta* BusEngine::getCodeById(uint8_t codeId) const noexcept {
  const int slot = findCodeSlot(codeId);
  return (slot >= 0) ? &codes_[slot] : nullptr;
}

const BusCodeMeta* BusEngine::getCodeBySlot(size_t slot) const noexcept {
  return (slot < ACHAEMENID_BUS_MAX_CODES && codes_[slot].valid) ? &codes_[slot] : nullptr;
}

const uint8_t* BusEngine::getCodePayload(const BusCodeMeta& meta) const noexcept {
  return arena_.slice(meta.arenaOffset, meta.length);
}

const BusRuleEntry* BusEngine::getRuleBySlot(size_t slot) const noexcept {
  return (slot < ACHAEMENID_BUS_MAX_RULES && rules_[slot].valid) ? &rules_[slot] : nullptr;
}

size_t BusEngine::activeBusCount() const noexcept {
  size_t c = 0U;
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_BUSES; ++i) {
    if (buses_[i].valid) ++c;
  }
  return c;
}

size_t BusEngine::activeCodeCount() const noexcept {
  size_t c = 0U;
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES; ++i) {
    if (codes_[i].valid) ++c;
  }
  return c;
}

size_t BusEngine::activeRuleCount() const noexcept {
  size_t c = 0U;
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_RULES; ++i) {
    if (rules_[i].valid) ++c;
  }
  return c;
}

void BusEngine::rebuildRuntimeHints() {
  for (size_t b = 0; b < ACHAEMENID_BUS_MAX_BUSES; ++b) {
    busRxCodeMask_[b] = 0U;
    busPollCodeMask_[b] = 0U;
    drivers_[b].rxTargetLen = 0U;
    drivers_[b].startByte = 0U;
    drivers_[b].endByte = 0U;
  }

  for (size_t c = 0; c < ACHAEMENID_BUS_MAX_CODES; ++c) {
    const BusCodeMeta& code = codes_[c];
    if (!code.enabled() || code.direction != BusCodeDirection::RxMatch) {
      continue;
    }
    const int bSlot = findBusSlot(code.busId);
    if (bSlot < 0) {
      continue;
    }
    const uint32_t bit = static_cast<uint32_t>(1UL << c);
    busRxCodeMask_[bSlot] |= bit;

    if (buses_[bSlot].kind == BusKind::Uart && code.length > 0U) {
      if (buses_[bSlot].uartFrameMode() == UartFrameMode::StartEnd && drivers_[bSlot].rxTargetLen == 0U) {
        drivers_[bSlot].startByte = code.firstByte;
        drivers_[bSlot].endByte = code.lastByte;
        drivers_[bSlot].rxTargetLen = code.length;
      } else if (buses_[bSlot].uartFrameMode() == UartFrameMode::FixedLen && drivers_[bSlot].rxTargetLen == 0U) {
        drivers_[bSlot].rxTargetLen = code.length;
      }
    } else if (code.pollIntervalMs >= kMinMasterPollMs &&
               (buses_[bSlot].kind == BusKind::I2c || buses_[bSlot].kind == BusKind::Spi)) {
      busPollCodeMask_[bSlot] |= bit;
    }
  }
}

void BusEngine::updateScheduler() {
  if (!taskHandle_.isValid()) {
    return;
  }
  bool hasUart = false;
  uint32_t minPollMs = 0xFFFFFFFFUL;
  for (size_t b = 0; b < ACHAEMENID_BUS_MAX_BUSES; ++b) {
    if (!buses_[b].enabled() || !drivers_[b].initialized) {
      continue;
    }
    if (buses_[b].kind == BusKind::Uart && busRxCodeMask_[b] != 0U) {
      hasUart = true;
    } else if (buses_[b].kind == BusKind::Ir && irStates_[b] != nullptr && irStates_[b]->hasRx) {
      if (minPollMs > 10UL) {
        minPollMs = 10UL;
      }
    }
    uint32_t mask = busPollCodeMask_[b];
    while (mask != 0U) {
      const unsigned idx = static_cast<unsigned>(__builtin_ctz(mask));
      mask &= (mask - 1U);
      const uint32_t p = codes_[idx].pollIntervalMs;
      if (p >= kMinMasterPollMs && p < minPollMs) {
        minPollMs = p;
      }
    }
  }

  if (hasUart) {
    taskHandle_.setInterval(kUartPollIntervalMs);
  } else if (minPollMs != 0xFFFFFFFFUL) {
    taskHandle_.setInterval(std::min<uint32_t>(minPollMs, 250UL));
  } else {
    taskHandle_.setInterval(0U);
    if (txQueue_.empty()) {
      taskHandle_.sleep();
    }
  }
}

void BusEngine::notifyConfigChanged(uint8_t reasonCode) {
  if (runtimeCtx_.eventBus != nullptr) {
    BusConfigChangedEvent evt{reasonCode};
    runtimeCtx_.eventBus->dispatch(evt);
  }
}

void BusEngine::flushTxQueue() {
  uint8_t budget = 8U;
  while (!txQueue_.empty() && budget-- > 0U) {
    const BusTxRequest req = txQueue_.front();
    txQueue_.pop();
    const int bSlot = findBusSlot(req.busId);
    const int cSlot = findCodeSlot(req.codeId);
    if (UNLIKELY(bSlot < 0 || cSlot < 0)) {
      continue;
    }
    const BusCodeMeta& meta = codes_[cSlot];
    const uint8_t* payload = arena_.slice(meta.arenaOffset, meta.length);
    const bool txOk = (buses_[bSlot].kind == BusKind::Ir)
                          ? BusIrDriver::transmit(irStates_[bSlot], meta.encoding, payload, meta.length)
                          : BusHardwareDrivers::write(drivers_[bSlot], buses_[bSlot], meta.encoding, meta.targetAddr,
                                                      meta.regAddr, payload, meta.length);
    if (UNLIKELY(!txOk)) {
      WARNINGF(FMT_COMPILE("[Bus] TX failed busId={:d} codeId={:d} len={:d}"), req.busId, req.codeId,
               static_cast<unsigned>(meta.length));
    }
  }
}

void BusEngine::pollMasterDevices(uint32_t nowMs) {
  uint8_t rxScratch[ACHAEMENID_BUS_MAX_FRAME_BYTES];
  for (size_t b = 0; b < ACHAEMENID_BUS_MAX_BUSES; ++b) {
    uint32_t mask = busPollCodeMask_[b];
    if (mask == 0U || !drivers_[b].initialized) {
      continue;
    }
    while (mask != 0U) {
      const unsigned idx = static_cast<unsigned>(__builtin_ctz(mask));
      mask &= (mask - 1U);
      const BusCodeMeta& code = codes_[idx];
      if ((nowMs - codeLastPollMs_[idx]) < code.pollIntervalMs) {
        continue;
      }
      codeLastPollMs_[idx] = nowMs;
      uint16_t rxLen = 0U;
      if (buses_[b].kind == BusKind::I2c && code.readLen > 0U) {
        if (BusHardwareDrivers::readI2cReg(drivers_[b], buses_[b], code.targetAddr, code.regAddr, code.readLen,
                                           rxScratch, rxLen)) {
          handleIncomingFrame(static_cast<uint8_t>(b), rxScratch, rxLen);
        }
      } else if (buses_[b].kind == BusKind::Spi && code.length > 0U) {
        const uint8_t* txData = arena_.slice(code.arenaOffset, code.length);
        if (txData != nullptr &&
            BusHardwareDrivers::transferSpi(drivers_[b], buses_[b], txData, code.length, rxScratch, rxLen)) {
          handleIncomingFrame(static_cast<uint8_t>(b), rxScratch, rxLen);
        }
      }
    }
  }
}

void BusEngine::handleIncomingFrame(uint8_t busSlotIdx, const uint8_t* frame, uint16_t len) {
  if (UNLIKELY(busSlotIdx >= ACHAEMENID_BUS_MAX_BUSES || frame == nullptr || len == 0U)) {
    return;
  }
  uint8_t matchedCodeId = BUS_CODE_ID_INVALID;
  if (!BusRuleMatcher::matchFrame(busRxCodeMask_[busSlotIdx], codes_, arena_, frame, len, matchedCodeId)) {
    return;
  }
  const uint8_t busId = buses_[busSlotIdx].busId;
  if (runtimeCtx_.eventBus != nullptr) {
    BusCodeMatchedEvent evt{busId, matchedCodeId, len};
    runtimeCtx_.eventBus->dispatch(evt);
  }
  BusRuleMatcher::dispatchMatchedCode(busId, matchedCodeId, rules_, ACHAEMENID_BUS_MAX_RULES, runtimeCtx_);
}

void BusEngine::onFrameReady(void* ctx, uint8_t busSlotIdx, const uint8_t* frame, uint16_t len) {
  static_cast<BusEngine*>(ctx)->handleIncomingFrame(busSlotIdx, frame, len);
}

void BusEngine::dispatchPinTrigger(int pin, bool state) {
  if (UNLIKELY(pin < 0 || pin > 127)) {
    return;
  }
  const uint8_t pinByte = static_cast<uint8_t>(pin);
  for (size_t i = 0U; i < ACHAEMENID_BUS_MAX_RULES; ++i) {
    const BusRuleEntry& r = rules_[i];
    if (!r.enabled() || r.busId != BUS_ID_PIN_TRIGGER || r.codeId != pinByte) {
      continue;
    }
    const bool matchAny = (r.flags & BUS_RULE_FLAG_TRIGGER_ANY) != 0U;
    const bool wantHigh = (r.flags & BUS_RULE_FLAG_TRIGGER_HIGH) != 0U;
    if (!matchAny && (state != wantHigh)) {
      continue;
    }
    BusRuleMatcher::dispatchMatchedCode(BUS_ID_PIN_TRIGGER, pinByte, &rules_[i], 1U, runtimeCtx_);
  }
}

HOT_PATH void BusEngine::processSlice() {
  flushTxQueue();
  const uint32_t nowMs = millis();

  for (size_t b = 0; b < ACHAEMENID_BUS_MAX_BUSES; ++b) {
    if (buses_[b].kind == BusKind::Uart && drivers_[b].initialized && busRxCodeMask_[b] != 0U) {
      BusHardwareDrivers::pollUart(drivers_[b], buses_[b], static_cast<uint8_t>(b), nowMs, &BusEngine::onFrameReady,
                                   this);
    } else if (buses_[b].kind == BusKind::Ir && irStates_[b] != nullptr && irStates_[b]->hasRx) {
      uint8_t irBuf[ACHAEMENID_BUS_MAX_FRAME_BYTES];
      uint16_t irLen = 0U;
      BusCodeEncoding irEnc = BusCodeEncoding::IrNec;
      if (BusIrDriver::pollRx(irStates_[b], irBuf, sizeof(irBuf), irLen, irEnc)) {
        if (runtimeCtx_.eventBus != nullptr) {
          IrFrameLearnedEvent learned{buses_[b].busId, static_cast<uint8_t>(irEnc), irLen, irBuf};
          runtimeCtx_.eventBus->dispatch(learned);
        }
        handleIncomingFrame(static_cast<uint8_t>(b), irBuf, irLen);
      }
    }
  }

  pollMasterDevices(nowMs);
}

AsyncState BusEngine::taskThunk(void* ctx) {
  static_cast<BusEngine*>(ctx)->processSlice();
  return AsyncState::Pending;
}

size_t BusEngine::exportStateJson(char* outBuf, size_t outBufSize) const noexcept {
  if (outBuf == nullptr || outBufSize < 32U) {
    return 0U;
  }
  size_t pos = 0U;
  auto appendFmt = [&](const auto& format, auto... args) -> bool {
    if (pos >= outBufSize) return false;
    const size_t avail = outBufSize - pos;
    const size_t need = uniuno::fmt_util::format_bounded(outBuf + pos, avail, format, args...);
    if (need >= avail) return false;
    pos += need;
    return true;
  };
  auto appendLit = [&](const char* lit) -> bool {
    const size_t len = std::strlen(lit);
    if (pos + len >= outBufSize) return false;
    std::memcpy(outBuf + pos, lit, len);
    pos += len;
    outBuf[pos] = '\0';
    return true;
  };

  if (!appendLit("{\"type\":\"bus_sync\",\"buses\":[")) return 0U;
  bool first = true;
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_BUSES; ++i) {
    if (!buses_[i].valid) continue;
    const BusConfig& b = buses_[i];
    if (!first && !appendLit(",")) return 0U;
    first = false;
    if (!appendFmt(FMT_COMPILE("{{\"id\":{:d},\"k\":{},\"f\":{:d},\"p\":[{:d},{:d},{:d},{:d}],\"v\":{}}}"), b.busId,
                   static_cast<unsigned>(b.kind), b.flags, b.pins[0], b.pins[1], b.pins[2], b.pins[3],
                   static_cast<unsigned long>(b.param))) {
      return 0U;
    }
  }

  if (!appendLit("],\"codes\":[")) return 0U;
  first = true;
  static constexpr char kHex[] = "0123456789ABCDEF";
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES; ++i) {
    if (!codes_[i].valid) continue;
    const BusCodeMeta& c = codes_[i];
    if (!first && !appendLit(",")) return 0U;
    first = false;
    if (!appendFmt(FMT_COMPILE("{{\"id\":{:d},\"b\":{:d},\"d\":{},\"e\":{},\"f\":{:d},\"a\":{:d},\"r\":{:d},\"l\":{:d},"
                               "\"m\":{},\"h\":\""),
                   c.codeId, c.busId, static_cast<unsigned>(c.direction), static_cast<unsigned>(c.encoding), c.flags,
                   c.targetAddr, c.regAddr, c.readLen, c.pollIntervalMs)) {
      return 0U;
    }
    const uint8_t* payload = arena_.slice(c.arenaOffset, c.length);
    if (payload != nullptr) {
      if (pos + static_cast<size_t>(c.length) * 2U + 3U >= outBufSize) return 0U;
      for (uint16_t j = 0; j < c.length; ++j) {
        outBuf[pos++] = kHex[(payload[j] >> 4) & 0x0FU];
        outBuf[pos++] = kHex[payload[j] & 0x0FU];
      }
      outBuf[pos] = '\0';
    }
    if (!appendLit("\"}")) return 0U;
  }

  if (!appendLit("],\"rules\":[")) return 0U;
  first = true;
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_RULES; ++i) {
    if (!rules_[i].valid) continue;
    const BusRuleEntry& r = rules_[i];
    if (!first && !appendLit(",")) return 0U;
    first = false;
    if (!appendFmt(FMT_COMPILE("{{\"id\":{:d},\"b\":{:d},\"c\":{:d},\"f\":{:d},\"k\":{},\"t\":{:d},\"v\":{:d},\"d\":{:"
                               "d},\"cl\":{:d},\"cc\":{:d}}}"),
                   r.ruleId, r.busId, r.codeId, r.flags, static_cast<unsigned>(r.actionKind), r.targetId, r.actionParam,
                   r.delaySec, r.conditionLogic, r.conditionCount)) {
      return 0U;
    }
    if (r.conditionCount > 0U) {
      if (!appendLit(",\"cd\":[")) return 0U;
      for (uint8_t ci = 0; ci < r.conditionCount; ++ci) {
        if (ci > 0U && !appendLit(",")) return 0U;
        const RuleCondition& cond = r.conditions[ci];
        if (!appendFmt(FMT_COMPILE("[{:d},{:d},{},{}]"), cond.sourcePin, cond.op, cond.value, cond.maxValue)) return 0U;
      }
      if (!appendLit("]")) return 0U;
    }
    if (!appendLit("}")) return 0U;
  }

  if (!appendLit("]}")) return 0U;
  return pos;
}

} // namespace bus
} // namespace uniuno

