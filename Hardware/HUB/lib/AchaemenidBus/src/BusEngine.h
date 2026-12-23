/**
 * @file BusEngine.h
 * @brief Extensible, zero-heap-hot-path Generic BusEngine (UART / I2C / SPI) for ESP32.
 *
 * Manages configurable hardware buses, variable-length packed TX/RX codes (PSRAM-backed on S3),
 * and condition-guarded bus rules with 0% CPU overhead when idle via ExecutorCore.
 */

#ifndef ACHAEMENID_BUS_ENGINE_H
#define ACHAEMENID_BUS_ENGINE_H

#include "BusDrivers.h"
#include "BusIrDriver.h"
#include "BusPayloadArena.h"
#include "BusRuleMatcher.h"
#include "BusTypes.h"
#include <Core/Async/Executor.h>
#include <Events/IEventDispatcher.h>
#include <Optimization/StaticQueue.h>
#include <PinManager.h>
#include <Timer/Timer.h>

namespace uniuno {
namespace bus {

class BusEngine {
public:
  BusEngine();
  ~BusEngine();

  BusEngine(const BusEngine&) = delete;
  BusEngine& operator=(const BusEngine&) = delete;

  void attach(Executor* executor, PinManager* pinManager, Timer* appTimer, IEventDispatcher* eventBus);

  bool upsertBus(const BusConfig& cfg, bool notify = true);
  bool deleteBus(uint8_t busId, bool cascade, bool notify = true);

  bool upsertCode(const BusCodeMeta& meta, const uint8_t* payload, uint16_t len, bool notify = true);
  bool deleteCode(uint8_t codeId, bool notify = true);

  bool upsertRule(const BusRuleEntry& rule, bool notify = true);
  bool deleteRule(uint8_t ruleId, bool notify = true);

  bool enqueueSendCode(uint8_t busId, uint8_t codeId);
  bool sendRawImmediate(uint8_t busId, BusCodeEncoding encoding, uint8_t targetAddr, uint8_t regAddr,
                        const uint8_t* payload, uint16_t len);

  const BusConfig* getBusById(uint8_t busId) const noexcept;
  const BusConfig* getBusBySlot(size_t slot) const noexcept;
  const BusCodeMeta* getCodeById(uint8_t codeId) const noexcept;
  const BusCodeMeta* getCodeBySlot(size_t slot) const noexcept;
  const uint8_t* getCodePayload(const BusCodeMeta& meta) const noexcept;
  const BusRuleEntry* getRuleBySlot(size_t slot) const noexcept;

  size_t activeBusCount() const noexcept;
  size_t activeCodeCount() const noexcept;
  size_t activeRuleCount() const noexcept;
  size_t arenaUsedBytes() const noexcept { return arena_.usedBytes(); }
  size_t arenaCapacityBytes() const noexcept { return arena_.capacityBytes(); }

  void rebuildRuntimeHints();
  size_t exportStateJson(char* outBuf, size_t outBufSize) const noexcept;
  void dispatchPinTrigger(int pin, bool state);

  HOT_PATH void processSlice();

private:
  static AsyncState taskThunk(void* ctx);
  static void onFrameReady(void* ctx, uint8_t busSlotIdx, const uint8_t* frame, uint16_t len);

  int findBusSlot(uint8_t busId) const noexcept;
  int findCodeSlot(uint8_t codeId) const noexcept;
  int findRuleSlot(uint8_t ruleId) const noexcept;
  void updateScheduler();
  void notifyConfigChanged(uint8_t reasonCode);
  void flushTxQueue();
  void pollMasterDevices(uint32_t nowMs);
  void handleIncomingFrame(uint8_t busSlotIdx, const uint8_t* frame, uint16_t len);
  void bindHardwareSlot(size_t slot);
  void unbindHardwareSlot(size_t slot);

  BusConfig buses_[ACHAEMENID_BUS_MAX_BUSES]{};
  BusDriverSlot drivers_[ACHAEMENID_BUS_MAX_BUSES]{};
  BusIrState* irStates_[ACHAEMENID_BUS_MAX_BUSES]{};
  uint32_t busRxCodeMask_[ACHAEMENID_BUS_MAX_BUSES]{};
  uint32_t busPollCodeMask_[ACHAEMENID_BUS_MAX_BUSES]{};
  uint8_t uartUnitUsedMask_ = 0U;
  uint8_t i2cUnitUsedMask_ = 0U;
  uint8_t spiUnitUsedMask_ = 0U;

  BusCodeMeta codes_[ACHAEMENID_BUS_MAX_CODES]{};
  uint32_t codeLastPollMs_[ACHAEMENID_BUS_MAX_CODES]{};
  BusPayloadArena<ACHAEMENID_BUS_ARENA_BYTES> arena_;
  BusRuleEntry rules_[ACHAEMENID_BUS_MAX_RULES]{};
  StaticQueue<BusTxRequest, ACHAEMENID_BUS_TX_QUEUE_CAP> txQueue_;

  Executor* executor_ = nullptr;
  TaskHandle taskHandle_;
  BusRuntimeContext runtimeCtx_;
};

} // namespace bus
} // namespace uniuno

#endif // ACHAEMENID_BUS_ENGINE_H

