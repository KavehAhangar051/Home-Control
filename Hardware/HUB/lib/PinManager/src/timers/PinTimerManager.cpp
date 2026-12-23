#include "PinTimerManager.h"
#include <Timer/Timer.h>

void PinTimerManager::cancelId(uniuno::TimerId& id) {
  if (id != uniuno::INVALID_TIMER_ID) {
    if (_timer != nullptr) {
      uniuno::TimerHandle(_timer, id, false).cancel();
    }
    id = uniuno::INVALID_TIMER_ID;
  }
}

void PinTimerManager::clearEntryTimers(PinEntry* entry) {
  if (UNLIKELY(entry == nullptr)) return;

  clearLutSlot(_ruleTimerPins, entry->ruleActionTimerId);
  clearLutSlot(_holdTimerPins, entry->holdTimerId);

  cancelId(entry->autoOffTimerId);
  cancelId(entry->cloudSyncTimerId);
  cancelId(entry->ruleActionTimerId);
  cancelId(entry->holdTimerId);
  cancelId(entry->doubleClickTimerId);
}

void PinTimerManager::clearRuleTimersOnUpdate(PinEntry* entry) {
  if (UNLIKELY(entry == nullptr)) return;

  clearLutSlot(_holdTimerPins, entry->holdTimerId);
  cancelId(entry->holdTimerId);
  cancelId(entry->doubleClickTimerId);
}

int PinTimerManager::findPinByRuleActionTimerId(uniuno::TimerId timerId) const {
  if (UNLIKELY(timerId == uniuno::INVALID_TIMER_ID)) return -1;

  // O(1) direct reverse LUT check with generation verification against PinEntry.
  const uint16_t idx = timerId.getIndex();
  if (LIKELY(idx < MAX_TIMER_MAP_ENTRIES)) {
    const int8_t pin = _ruleTimerPins[idx];
    if (pin >= 0) {
      const PinEntry* entry = _registry.getEntryByPinConst(pin);
      if (LIKELY(entry != nullptr && entry->active && entry->ruleActionTimerId == timerId)) {
        return pin;
      }
    }
  }

  // O(active_pins) safety fallback via Xtensa nsau active bitmask
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (entry->active && entry->ruleActionTimerId == timerId) {
      return entry->pinNumber;
    }
  }
  return -1;
}

int PinTimerManager::findPinByHoldTimerId(uniuno::TimerId timerId) const {
  if (UNLIKELY(timerId == uniuno::INVALID_TIMER_ID)) return -1;

  // O(1) direct reverse LUT check with generation verification against PinEntry.
  const uint16_t idx = timerId.getIndex();
  if (LIKELY(idx < MAX_TIMER_MAP_ENTRIES)) {
    const int8_t pin = _holdTimerPins[idx];
    if (pin >= 0) {
      const PinEntry* entry = _registry.getEntryByPinConst(pin);
      if (LIKELY(entry != nullptr && entry->active && entry->holdTimerId == timerId)) {
        return pin;
      }
    }
  }

  // O(active_pins) safety fallback via Xtensa nsau active bitmask
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (entry->active && entry->holdTimerId == timerId) {
      return entry->pinNumber;
    }
  }
  return -1;
}
