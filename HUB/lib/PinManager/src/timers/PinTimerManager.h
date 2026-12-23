#ifndef PIN_TIMER_MANAGER_H
#define PIN_TIMER_MANAGER_H

#include "../PinRegistry.h"
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaPinAsm.h>
#include <Timer/TimerHandle.h>

static constexpr size_t MAX_TIMER_MAP_ENTRIES = 32;

/**
 * @brief Manages compact TimerId fields associated with each hardware pin.
 * Uses 1-byte pin LUTs (64 B total vs 1,024 B) with O(1) generation verification
 * against the entry's stored TimerId and a single cached ITimer* pointer.
 */
class PinTimerManager {
public:
  explicit PinTimerManager(PinRegistry& registry) : _registry(registry), _timer(nullptr) {
    for (size_t i = 0; i < MAX_TIMER_MAP_ENTRIES; ++i) {
      _ruleTimerPins[i] = -1;
      _holdTimerPins[i] = -1;
    }
  }

  HOT_PATH FORCE_INLINE int getAutoOffDelayByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->autoOffDelay : 0;
  }

  HOT_PATH FORCE_INLINE void setAutoOffDelayByPin(int pin, int delay) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->autoOffDelay = static_cast<uint16_t>(delay);
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getTimerIdByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? makeHandle(entry->autoOffTimerId) : uniuno::TimerHandle();
  }

  HOT_PATH FORCE_INLINE void setTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) {
      cacheTimerPtr(timer);
      entry->autoOffTimerId = timer.getId();
    }
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getCloudSyncTimerIdByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? makeHandle(entry->cloudSyncTimerId) : uniuno::TimerHandle();
  }

  HOT_PATH FORCE_INLINE void setCloudSyncTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) {
      cacheTimerPtr(timer);
      entry->cloudSyncTimerId = timer.getId();
    }
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getRuleActionTimerIdByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? makeHandle(entry->ruleActionTimerId) : uniuno::TimerHandle();
  }

  HOT_PATH FORCE_INLINE void setRuleActionTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) {
      cacheTimerPtr(timer);
      updateTimerLut(_ruleTimerPins, entry->ruleActionTimerId, timer.getId(), pin);
    }
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getHoldTimerIdByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? makeHandle(entry->holdTimerId) : uniuno::TimerHandle();
  }

  HOT_PATH FORCE_INLINE void setHoldTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) {
      cacheTimerPtr(timer);
      updateTimerLut(_holdTimerPins, entry->holdTimerId, timer.getId(), pin);
    }
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getDoubleClickTimerIdByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? makeHandle(entry->doubleClickTimerId) : uniuno::TimerHandle();
  }

  HOT_PATH FORCE_INLINE void setDoubleClickTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) {
      cacheTimerPtr(timer);
      entry->doubleClickTimerId = timer.getId();
    }
  }

  HOT_PATH FORCE_INLINE unsigned long getRemainingMs(uniuno::TimerId id) const {
    return (id != uniuno::INVALID_TIMER_ID && _timer != nullptr)
               ? uniuno::TimerHandle(_timer, id, false).getRemainingMs()
               : 0UL;
  }

  /**
   * @brief Cancel and reset all timers on an entry while keeping reverse LUTs coherent.
   */
  void clearEntryTimers(PinEntry* entry);

  /**
   * @brief Cancel hold + double-click timers on rule update while keeping _holdTimerPins coherent.
   */
  void clearRuleTimersOnUpdate(PinEntry* entry);

  int findPinByRuleActionTimerId(uniuno::TimerId timerId) const;
  int findPinByHoldTimerId(uniuno::TimerId timerId) const;

private:
  FORCE_INLINE void cacheTimerPtr(const uniuno::TimerHandle& handle) {
    if (handle.getTimer() != nullptr) {
      _timer = handle.getTimer();
    }
  }

  FORCE_INLINE uniuno::TimerHandle makeHandle(uniuno::TimerId id) const {
    return (id != uniuno::INVALID_TIMER_ID && _timer != nullptr) ? uniuno::TimerHandle(_timer, id, false)
                                                                 : uniuno::TimerHandle();
  }

  FORCE_INLINE static void clearLutSlot(int8_t* lut, uniuno::TimerId id) {
    if (id != uniuno::INVALID_TIMER_ID) {
      const uint16_t idx = id.getIndex();
      if (LIKELY(idx < MAX_TIMER_MAP_ENTRIES)) {
        lut[idx] = -1;
      }
    }
  }

  FORCE_INLINE static void updateTimerLut(int8_t* lut, uniuno::TimerId& field, uniuno::TimerId nextId, int pin) {
    clearLutSlot(lut, field);
    field = nextId;
    if (nextId != uniuno::INVALID_TIMER_ID) {
      const uint16_t newIdx = nextId.getIndex();
      if (LIKELY(newIdx < MAX_TIMER_MAP_ENTRIES)) {
        lut[newIdx] = static_cast<int8_t>(pin);
      }
    }
  }

  void cancelId(uniuno::TimerId& id);

  PinRegistry& _registry;
  uniuno::ITimer* _timer;
  int8_t _ruleTimerPins[MAX_TIMER_MAP_ENTRIES];
  int8_t _holdTimerPins[MAX_TIMER_MAP_ENTRIES];
};

#endif // PIN_TIMER_MANAGER_H
