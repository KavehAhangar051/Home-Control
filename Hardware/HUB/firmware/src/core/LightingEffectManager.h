#ifndef LIGHTING_EFFECT_MANAGER_H
#define LIGHTING_EFFECT_MANAGER_H

#include <Arduino.h>
#include <AchaemenidConfigProtocol.h>
#include <AppEvents.h>
#include <Core/Async/Executor.h>
#include <Events/IEventDispatcher.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/PsramAlloc.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaPinAsm.h>
#include <PinManager.h>
#include <Timer/Optimization/TimerAsm.h>
#include <stdint.h>

namespace uniuno {

/**
 * @brief Non-blocking, event-driven autonomous lighting effect engine for ESP32.
 *
 * Uses the custom `uniuno::Executor` IRAM reactor (hardware CCOUNT fast-gate,
 * zero-heap static slots, 0% CPU when idle), O(active) Xtensa bitmask traversal,
 * division-free Granlund-Montgomery reciprocal math, fixed-phase deadline tracking,
 * and decoupled EventBus v2 telemetry (`LightingEffectStatusEvent`, coalesced
 * `LightingEffectTickEvent`, and final `PinStateChangedEvent`):
 *  - LIGHT_EFFECT_BLINK (0): Digital/binary toggling on strict phase grid `intervalMs`
 *  - LIGHT_EFFECT_FADE  (1): Smooth integer linear fade (peak -> min -> peak) on PWM pins
 */
class LightingEffectManager {
  static_assert(ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS > 0 && ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS <= 32,
                "ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS must be in [1..32] for 32-bit Xtensa bitmask");

public:
  LightingEffectManager() = default;
  ~LightingEffectManager() {
    _taskHandle.cancel();
    uniuno::psramFree(_slots);
    _slots = nullptr;
  }

  void begin(PinManager* pinMgr, Executor* exec, IEventDispatcher* eventBus) {
    _taskHandle.cancel();
    _pinManager = pinMgr;
    _executor = exec;
    _eventBus = eventBus;
    if (_executor != nullptr) {
      _taskHandle =
          _executor->executeRawEventDriven(&LightingEffectManager::effectTaskThunk, this, TaskPriority::Background);
    }
  }

  /// Tier-1 zero-closure EventBus v2 member delegate for LightingEffectCommandEvent.
  void onCommand(LightingEffectCommandEvent* evt);

  HOT_PATH FORCE_INLINE bool hasActive() const { return _activeMask != 0U; }

  bool startBatch(const LightingEffectCommandEvent& cmd);
  bool startPin(int pin, LightingEffectType type, uint16_t intervalMs, uint8_t repeatCount, uint16_t durationSec,
                uint8_t minPercent, uint8_t maxPercent, LightingEffectEndBehavior endBehavior);
  void stopPin(int pin, bool applyEndBehavior, LightingEffectEndBehavior overrideEnd = LIGHT_EFFECT_END_RESTORE);
  void stopAll(bool applyEndBehavior, LightingEffectEndBehavior overrideEnd = LIGHT_EFFECT_END_RESTORE);

  HOT_PATH void process();

private:
  struct Slot {
    int8_t pin = -1;
    uint8_t effectType = LIGHT_EFFECT_BLINK;
    uint8_t endBehavior = LIGHT_EFFECT_END_RESTORE;
    uint8_t repeatLimit = 0;
    uint16_t halfStepsDone = 0;
    uint16_t originalDuty = 0;
    uint16_t minDuty = 0;
    uint16_t maxDuty = 0;
    uint16_t maxScale = 0;
    uint16_t lastAppliedDuty = 0xFFFF;
    uint16_t intervalMs = DEFAULT_EFFECT_INTERVAL_MS;
    uint8_t resolution = 0;
    uint32_t startedAtMs = 0;
    uint32_t nextStepAtMs = 0;
    uint32_t lastTickEmitMs = 0;
    uint32_t durationMs = 0;
    xtensa_asm::FastDivU32 invPeriod{0U, 0U};
    xtensa_asm::FastDivU32 invHalf{0U, 0U};
    bool active : 1;
    bool originalState : 1;
    bool currentPhaseOn : 1;
    bool isAnalogOut : 1;
    bool useHwFade : 1;

    void reset() {
      pin = -1;
      effectType = LIGHT_EFFECT_BLINK;
      endBehavior = LIGHT_EFFECT_END_RESTORE;
      repeatLimit = 0;
      halfStepsDone = 0;
      originalDuty = 0;
      minDuty = 0;
      maxDuty = 0;
      maxScale = 0;
      lastAppliedDuty = 0xFFFF;
      intervalMs = DEFAULT_EFFECT_INTERVAL_MS;
      resolution = 0;
      startedAtMs = 0;
      nextStepAtMs = 0;
      lastTickEmitMs = 0;
      durationMs = 0;
      invPeriod = {0U, 0U};
      invHalf = {0U, 0U};
      active = false;
      originalState = false;
      currentPhaseOn = false;
      isAnalogOut = false;
      useHwFade = false;
    }

    Slot() { reset(); }
  };

  bool ensureSlotsAllocated();
  int findSlotByPin(int pin) const;
  int allocateSlot(int pin);
  void finishSlot(int slotIdx, bool applyEndBehavior, LightingEffectEndBehavior endOverride);
  void applyHardwareBlink(Slot& slot, bool on, bool notifyRemote, bool isPeriodicTick);
  void applyHardwareFadeDuty(Slot& slot, uint16_t duty, uint32_t now, bool forceEmit = false);
  bool kickHardwareFadeHalf(Slot& slot, bool fadeUp, uint32_t halfMs, uint32_t now);
  uint32_t computeNextDelayMs(uint32_t now) const;
  void syncAsyncWorker(uint32_t now);
  static AsyncState effectTaskThunk(void* ctx);

  // Lazy-allocated in PSRAM on first active effect (saves ~740 B internal .bss; 40ms Fade step is unaffected).
  Slot* _slots = nullptr;
  PinManager* _pinManager = nullptr;
  Executor* _executor = nullptr;
  IEventDispatcher* _eventBus = nullptr;
  TaskHandle _taskHandle{};
  uint32_t _activeMask = 0U;
};

} // namespace uniuno

#endif // LIGHTING_EFFECT_MANAGER_H
