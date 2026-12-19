#include "PinTimerManager.h"
#include <Timer/Timer.h>

void PinTimerManager::clearEntryTimers(PinEntry* entry) {
  if (UNLIKELY(entry == nullptr)) return;

  if (entry->ruleActionTimer.getId() != uniuno::INVALID_TIMER_ID) {
    const uint16_t oldIdx = entry->ruleActionTimer.getId().getIndex();
    if (LIKELY(oldIdx < MAX_TIMER_MAP_ENTRIES)) {
      _ruleTimerMap[oldIdx].id = uniuno::INVALID_TIMER_ID;
      _ruleTimerMap[oldIdx].pin = -1;
    }
  }
  if (entry->holdTimer.getId() != uniuno::INVALID_TIMER_ID) {
    const uint16_t oldIdx = entry->holdTimer.getId().getIndex();
    if (LIKELY(oldIdx < MAX_TIMER_MAP_ENTRIES)) {
      _holdTimerMap[oldIdx].id = uniuno::INVALID_TIMER_ID;
      _holdTimerMap[oldIdx].pin = -1;
    }
  }

  entry->autoOffTimer.cancel();
  entry->autoOffTimer = uniuno::TimerHandle();
  entry->cloudSyncTimer.cancel();
  entry->cloudSyncTimer = uniuno::TimerHandle();
  entry->ruleActionTimer.cancel();
  entry->ruleActionTimer = uniuno::TimerHandle();
  entry->holdTimer.cancel();
  entry->holdTimer = uniuno::TimerHandle();
  entry->doubleClickTimer.cancel();
  entry->doubleClickTimer = uniuno::TimerHandle();
}

void PinTimerManager::clearRuleTimersOnUpdate(PinEntry* entry) {
  if (UNLIKELY(entry == nullptr)) return;

  if (entry->holdTimer.getId() != uniuno::INVALID_TIMER_ID) {
    const uint16_t oldIdx = entry->holdTimer.getId().getIndex();
    if (LIKELY(oldIdx < MAX_TIMER_MAP_ENTRIES)) {
      _holdTimerMap[oldIdx].id = uniuno::INVALID_TIMER_ID;
      _holdTimerMap[oldIdx].pin = -1;
    }
  }

  entry->holdTimer.cancel();
  entry->holdTimer = uniuno::TimerHandle();
  entry->doubleClickTimer.cancel();
  entry->doubleClickTimer = uniuno::TimerHandle();
}

int PinTimerManager::findPinByRuleActionTimerId(uniuno::TimerId timerId) const {
  if (UNLIKELY(timerId == uniuno::INVALID_TIMER_ID)) return -1;

  // O(1) direct reverse LUT check
  const uint16_t idx = timerId.getIndex();
  if (LIKELY(idx < MAX_TIMER_MAP_ENTRIES && _ruleTimerMap[idx].id == timerId)) {
    return _ruleTimerMap[idx].pin;
  }

  // O(active_pins) safety fallback via Xtensa nsau active bitmask
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (entry->active && entry->ruleActionTimer.getId() == timerId) {
      return entry->pinNumber;
    }
  }
  return -1;
}

int PinTimerManager::findPinByHoldTimerId(uniuno::TimerId timerId) const {
  if (UNLIKELY(timerId == uniuno::INVALID_TIMER_ID)) return -1;

  // O(1) direct reverse LUT check
  const uint16_t idx = timerId.getIndex();
  if (LIKELY(idx < MAX_TIMER_MAP_ENTRIES && _holdTimerMap[idx].id == timerId)) {
    return _holdTimerMap[idx].pin;
  }

  // O(active_pins) safety fallback via Xtensa nsau active bitmask
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (entry->active && entry->holdTimer.getId() == timerId) {
      return entry->pinNumber;
    }
  }
  return -1;
}
