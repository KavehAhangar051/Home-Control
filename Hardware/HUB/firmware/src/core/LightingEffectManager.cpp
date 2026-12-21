#include "LightingEffectManager.h"
#include <Timer/Timer.h>
#include <Utilities/logging.h>

namespace uniuno {

namespace {
constexpr uint32_t FADE_UPDATE_STEP_MS = 40UL;
constexpr uint16_t MIN_FADE_CYCLE_MS = 200U;
constexpr uint32_t MIN_WORKER_INTERVAL_MS = 10UL;
constexpr uint32_t MAX_WORKER_INTERVAL_MS = 5000UL;

constexpr uint32_t VALID_SLOT_MASK = (ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS >= 32)
                                         ? 0xFFFFFFFFUL
                                         : ((1UL << ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS) - 1UL);

uint16_t percentToScaleDuty(uint8_t percent, uint16_t maxScale) {
  if (percent == 0U) return 0U;
  if (percent >= 100U) return maxScale;
  return static_cast<uint16_t>(xtensa_asm::asm_div100_u32(static_cast<uint32_t>(percent) * maxScale + 50UL));
}
} // namespace

int LightingEffectManager::findSlotByPin(int pin) const {
  uint32_t mask = _activeMask;
  while (mask != 0U) {
    const uint8_t i = xtensa_asm::asm_pop_lsb32(mask);
    if (_slots[i].pin == pin) {
      return static_cast<int>(i);
    }
  }
  return -1;
}

int LightingEffectManager::allocateSlot(int pin) {
  const int existing = findSlotByPin(pin);
  if (existing >= 0) {
    return existing;
  }
  const uint32_t freeMask = (~_activeMask) & VALID_SLOT_MASK;
  if (UNLIKELY(freeMask == 0U)) {
    return -1;
  }
  return static_cast<int>(xtensa_asm::asm_ctz32(freeMask));
}

uint32_t LightingEffectManager::computeNextDelayMs(uint32_t now) const {
  uint32_t minDelay = MAX_WORKER_INTERVAL_MS;
  uint32_t mask = _activeMask;
  while (mask != 0U) {
    const uint8_t i = xtensa_asm::asm_pop_lsb32(mask);
    const Slot& slot = _slots[i];

    if (asm_opt::is_timer_expired(now, slot.nextStepAtMs)) {
      return MIN_WORKER_INTERVAL_MS;
    }
    const uint32_t stepRem = slot.nextStepAtMs - now;
    if (stepRem < minDelay) minDelay = stepRem;

    if (slot.durationMs > 0UL) {
      const uint32_t endAt = slot.startedAtMs + slot.durationMs;
      if (asm_opt::is_timer_expired(now, endAt)) {
        return MIN_WORKER_INTERVAL_MS;
      }
      const uint32_t endRem = endAt - now;
      if (endRem < minDelay) minDelay = endRem;
    }
  }
  return minDelay < MIN_WORKER_INTERVAL_MS ? MIN_WORKER_INTERVAL_MS : minDelay;
}

void LightingEffectManager::syncAsyncWorker(uint32_t now) {
  if (_executor == nullptr) return;

  if (!_taskHandle.isAlive()) {
    if (_activeMask == 0U) return;
    _taskHandle =
        _executor->executeRawEventDriven(&LightingEffectManager::effectTaskThunk, this, TaskPriority::Background);
  }

  if (_activeMask == 0U) {
    _taskHandle.sleep();
    return;
  }

  _taskHandle.scheduleAfter(computeNextDelayMs(now));
}

AsyncState LightingEffectManager::effectTaskThunk(void* ctx) {
  auto* self = static_cast<LightingEffectManager*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->process();
    if (self->_activeMask != 0U) {
      self->_taskHandle.scheduleAfter(self->computeNextDelayMs(millis()));
    } else {
      self->_taskHandle.sleep();
    }
  }
  return AsyncState::Pending;
}

void LightingEffectManager::onCommand(LightingEffectCommandEvent* evt) {
  if (evt == nullptr) return;
  if (evt->isStart) {
    startBatch(*evt);
  } else if (evt->pinCount == 0U) {
    stopAll(evt->applyEndBehavior, evt->endBehavior);
  } else {
    for (uint8_t i = 0; i < evt->pinCount && i < LightingEffectCommandEvent::MAX_PINS; ++i) {
      stopPin(evt->pins[i], evt->applyEndBehavior, evt->endBehavior);
    }
  }
}

bool LightingEffectManager::startBatch(const LightingEffectCommandEvent& cmd) {
  bool anyStarted = false;
  for (uint8_t i = 0; i < cmd.pinCount && i < LightingEffectCommandEvent::MAX_PINS; ++i) {
    if (startPin(cmd.pins[i], cmd.effectType, cmd.intervalMs, cmd.repeatCount, cmd.durationSec, cmd.minPercent,
                 cmd.maxPercent, cmd.endBehavior)) {
      anyStarted = true;
    }
  }
  return anyStarted;
}

bool LightingEffectManager::startPin(int pin, LightingEffectType type, uint16_t intervalMs, uint8_t repeatCount,
                                     uint16_t durationSec, uint8_t minPercent, uint8_t maxPercent,
                                     LightingEffectEndBehavior endBehavior) {
  if (_pinManager == nullptr || !isValidManagedPin(pin) || !_pinManager->hasPin(pin)) {
    return false;
  }

  if (_pinManager->isAnalogInputPin(pin)) {
    return false;
  }

  // Digital pin registry entries cannot execute PWM analog fade; degrade cleanly to digital blink.
  const SegmentType sType = _pinManager->getSegmentTypeByPin(pin);
  if (sType != SegmentType::Output && sType != SegmentType::AnalogOutput) {
    return false;
  }
  const bool isAnalogOut = (sType == SegmentType::AnalogOutput);
  const LightingEffectType resolvedType =
      (type == LIGHT_EFFECT_FADE && isAnalogOut) ? LIGHT_EFFECT_FADE : LIGHT_EFFECT_BLINK;

  const int idx = allocateSlot(pin);
  if (idx < 0) {
    WARNINGF("[LightingFX] No free effect slots (max=%u); ignoring GPIO %d",
             static_cast<unsigned int>(ACHAEMENID_MAX_LIGHTING_EFFECT_SLOTS), pin);
    return false;
  }

  // Replacing a running effect preserves the original pre-effect snapshot if one is already active on this pin.
  const bool wasAlreadyActive = _slots[idx].active;
  const bool preservedOrigState = wasAlreadyActive ? _slots[idx].originalState : _pinManager->getPinState(pin);
  const int16_t currentAnalog = _pinManager->getPinAnalogValue(pin);
  const uint16_t preservedOrigDuty =
      wasAlreadyActive ? _slots[idx].originalDuty : (currentAnalog > 0 ? static_cast<uint16_t>(currentAnalog) : 0U);

  _activeMask |= (1UL << static_cast<uint8_t>(idx));

  // Cancel any competing Dashboard auto-off timer while this hardware effect owns the pin.
  uniuno::TimerHandle autoOff = _pinManager->getTimerIdByPin(pin);
  if (autoOff.isActive()) autoOff.cancel();
  _pinManager->setTimerIdByPin(pin, uniuno::TimerHandle());

  Slot& slot = _slots[idx];
  slot.reset();
  slot.active = true;
  slot.pin = static_cast<int8_t>(pin);
  slot.effectType = resolvedType;
  slot.endBehavior = endBehavior;
  slot.repeatLimit = repeatCount > MAX_EFFECT_REPEAT_COUNT ? MAX_EFFECT_REPEAT_COUNT : repeatCount;
  slot.originalState = preservedOrigState;
  slot.originalDuty = preservedOrigDuty;

  const uint16_t clampedInterval = intervalMs < MIN_EFFECT_INTERVAL_MS
                                       ? MIN_EFFECT_INTERVAL_MS
                                       : (intervalMs > MAX_EFFECT_INTERVAL_MS ? MAX_EFFECT_INTERVAL_MS : intervalMs);
  slot.intervalMs =
      (resolvedType == LIGHT_EFFECT_FADE && clampedInterval < MIN_FADE_CYCLE_MS) ? MIN_FADE_CYCLE_MS : clampedInterval;
  slot.durationMs = durationSec > 0 ? (static_cast<uint32_t>(durationSec) * 1000UL) : 0UL;
  if (resolvedType == LIGHT_EFFECT_FADE) {
    slot.invPeriod = xtensa_asm::make_fast_div_u32(slot.intervalMs);
    slot.invHalf = xtensa_asm::make_fast_div_u32(static_cast<uint16_t>(slot.intervalMs >> 1));
  }

  const uint32_t now = millis();
  slot.startedAtMs = now;
  slot.nextStepAtMs = now + (resolvedType == LIGHT_EFFECT_FADE ? FADE_UPDATE_STEP_MS : slot.intervalMs);

  if (isAnalogOut) {
    const uint8_t res = _pinManager->getPinPwmResolution(pin);
    const uint16_t maxScale = static_cast<uint16_t>(
        (1UL << (res >= MIN_PWM_RESOLUTION && res <= MAX_PWM_RESOLUTION ? res : DEFAULT_PWM_RESOLUTION)) - 1UL);
    slot.minDuty = percentToScaleDuty(minPercent, maxScale);
    if (maxPercent == EFFECT_PEAK_CURRENT) {
      slot.maxDuty = (preservedOrigDuty > slot.minDuty) ? preservedOrigDuty : percentToScaleDuty(50U, maxScale);
      if (slot.maxDuty <= slot.minDuty) slot.maxDuty = maxScale;
    } else {
      slot.maxDuty = percentToScaleDuty(maxPercent, maxScale);
      if (slot.maxDuty < slot.minDuty) slot.maxDuty = slot.minDuty;
    }
  }

  if (resolvedType == LIGHT_EFFECT_FADE) {
    applyHardwareFadeDuty(slot, slot.maxDuty);
  } else {
    slot.currentPhaseOn = !slot.originalState;
    applyHardwareBlink(slot, slot.currentPhaseOn, true, true);
  }

  if (_eventBus != nullptr) {
    LightingEffectStatusEvent statusEvt{pin, resolvedType, true};
    _eventBus->post(statusEvt, EventPriority::Low);
  }
  syncAsyncWorker(now);
  INFOF("[LightingFX] Started async %s on GPIO %d (interval=%ums, repeat=%u, dur=%lus)",
        resolvedType == LIGHT_EFFECT_FADE ? "FADE" : "BLINK", pin, static_cast<unsigned int>(slot.intervalMs),
        static_cast<unsigned int>(slot.repeatLimit), static_cast<unsigned long>(durationSec));
  return true;
}

void LightingEffectManager::stopPin(int pin, bool applyEndBehavior, LightingEffectEndBehavior overrideEnd) {
  const int idx = findSlotByPin(pin);
  if (idx < 0) return;
  finishSlot(idx, applyEndBehavior, overrideEnd);
  syncAsyncWorker(millis());
}

void LightingEffectManager::stopAll(bool applyEndBehavior, LightingEffectEndBehavior overrideEnd) {
  uint32_t mask = _activeMask;
  while (mask != 0U) {
    const uint8_t i = xtensa_asm::asm_pop_lsb32(mask);
    if (!_slots[i].active) continue;
    finishSlot(static_cast<int>(i), applyEndBehavior, overrideEnd);
  }
  syncAsyncWorker(millis());
}

void LightingEffectManager::applyHardwareBlink(Slot& slot, bool on, bool notifyRemote, bool isPeriodicTick) {
  if (_pinManager == nullptr) return;
  bool applied = false;
  bool reportedState = on;
  int16_t reportedAnalog = RULE_ANALOG_VALUE_UNSET;
  uint8_t reportedRes = 0U;

  if (_pinManager->isAnalogOutputPin(slot.pin)) {
    const uint16_t targetDuty = on ? slot.maxDuty : slot.minDuty;
    applied = _pinManager->setPinAnalogValue(slot.pin, targetDuty);
    reportedState = targetDuty > 0U;
    reportedAnalog = static_cast<int16_t>(targetDuty);
    reportedRes = _pinManager->getPinPwmResolution(slot.pin);
  } else {
    applied = _pinManager->setPinState(slot.pin, on);
  }

  if (applied && notifyRemote && _eventBus != nullptr) {
    if (isPeriodicTick) {
      LightingEffectTickEvent tickEvt{slot.pin, reportedAnalog, reportedRes, reportedState};
      _eventBus->postCoalesced(tickEvt, static_cast<uint32_t>(slot.pin) + 1U, EventPriority::Low);
    } else {
      PinStateChangedEvent changedEvt{slot.pin,      reportedState, false, PinStateChangeOrigin::Automation,
                                      reportedAnalog, reportedRes};
      _eventBus->dispatch(changedEvt);
    }
  }
}

void LightingEffectManager::applyHardwareFadeDuty(Slot& slot, uint16_t duty) {
  if (_pinManager == nullptr || slot.lastAppliedDuty == duty) return;
  if (!_pinManager->setPinAnalogValue(slot.pin, duty)) return;
  slot.lastAppliedDuty = duty;

  // Fade changes bypass PinStateChangedEvent while the effect is running. Publish
  // coalesced PWM telemetry so the dashboard can render the live ramp, not only
  // the final state when the effect ends.
  if (_eventBus != nullptr) {
    const int16_t analogValue = static_cast<int16_t>(duty);
    const uint8_t resolution = _pinManager->getPinPwmResolution(slot.pin);
    LightingEffectTickEvent tickEvt{slot.pin, analogValue, resolution, duty > 0U};
    _eventBus->postCoalesced(tickEvt, static_cast<uint32_t>(slot.pin) + 1U, EventPriority::Low);
  }
}

void LightingEffectManager::finishSlot(int slotIdx, bool applyEndBehavior, LightingEffectEndBehavior endOverride) {
  Slot& slot = _slots[slotIdx];
  const int pin = slot.pin;
  const bool origState = slot.originalState;
  const uint16_t origDuty = slot.originalDuty;
  const LightingEffectType type = static_cast<LightingEffectType>(slot.effectType);
  const LightingEffectEndBehavior finalBehavior =
      applyEndBehavior
          ? (endOverride != LIGHT_EFFECT_END_RESTORE ? endOverride
                                                     : static_cast<LightingEffectEndBehavior>(slot.endBehavior))
          : LIGHT_EFFECT_END_RESTORE;

  slot.reset();
  _activeMask &= ~(1UL << static_cast<uint8_t>(slotIdx));

  if (applyEndBehavior && _pinManager != nullptr) {
    const bool isAnalogOut = _pinManager->isAnalogOutputPin(pin);
    if (finalBehavior == LIGHT_EFFECT_END_OFF) {
      if (isAnalogOut) {
        _pinManager->setPinAnalogValue(pin, 0U);
      } else {
        _pinManager->setPinState(pin, false);
      }
    } else if (finalBehavior == LIGHT_EFFECT_END_ON) {
      if (isAnalogOut) {
        const uint8_t res = _pinManager->getPinPwmResolution(pin);
        const uint16_t maxScale = static_cast<uint16_t>(
            (1UL << (res >= MIN_PWM_RESOLUTION && res <= MAX_PWM_RESOLUTION ? res : DEFAULT_PWM_RESOLUTION)) - 1UL);
        _pinManager->setPinAnalogValue(pin, origDuty > 0U ? origDuty : maxScale);
      } else {
        _pinManager->setPinState(pin, true);
      }
    } else {
      // LIGHT_EFFECT_END_RESTORE
      if (isAnalogOut) {
        _pinManager->setPinAnalogValue(pin, origDuty);
      } else {
        _pinManager->setPinState(pin, origState);
      }
    }

    if (_eventBus != nullptr) {
      PinStateChangedEvent changedEvt{pin,
                                      _pinManager->getPinState(pin),
                                      true,
                                      PinStateChangeOrigin::Automation,
                                      _pinManager->getPinAnalogValue(pin),
                                      _pinManager->getPinPwmResolution(pin)};
      _eventBus->dispatch(changedEvt);
    }
  }

  if (_eventBus != nullptr) {
    LightingEffectStatusEvent statusEvt{pin, type, false};
    _eventBus->post(statusEvt, EventPriority::Low);
  }
  INFOF("[LightingFX] Stopped on GPIO %d", pin);
}

HOT_PATH void LightingEffectManager::process() {
  uint32_t mask = _activeMask;
  if (mask == 0U || _pinManager == nullptr) return;

  const uint32_t now = millis();
  while (mask != 0U) {
    const uint8_t idx = xtensa_asm::asm_pop_lsb32(mask);
    Slot& slot = _slots[idx];
    if (UNLIKELY(!slot.active)) continue;

    const uint32_t elapsedTotal = now - slot.startedAtMs;
    if (slot.durationMs > 0UL && elapsedTotal >= slot.durationMs) {
      finishSlot(static_cast<int>(idx), true, static_cast<LightingEffectEndBehavior>(slot.endBehavior));
      continue;
    }

    if (!asm_opt::is_timer_expired(now, slot.nextStepAtMs)) {
      continue;
    }

    if (slot.effectType == LIGHT_EFFECT_FADE) {
      slot.nextStepAtMs = now + FADE_UPDATE_STEP_MS;

      const uint32_t periodMs = slot.intervalMs;
      // Division-free Granlund-Montgomery reciprocal multiply (~5 cycles vs ~40-cycle div/mod)
      const uint32_t cycles = LIKELY(elapsedTotal < 0x80000000UL)
                                  ? xtensa_asm::asm_fast_div_u32(elapsedTotal, slot.invPeriod)
                                  : (elapsedTotal / periodMs);
      if (slot.repeatLimit > 0U && cycles >= slot.repeatLimit) {
        finishSlot(static_cast<int>(idx), true, static_cast<LightingEffectEndBehavior>(slot.endBehavior));
        continue;
      }

      const uint32_t cyclePos = elapsedTotal - (cycles * periodMs);
      const uint32_t half = periodMs >> 1;
      const uint32_t span = slot.maxDuty >= slot.minDuty ? static_cast<uint32_t>(slot.maxDuty - slot.minDuty) : 0UL;
      uint16_t nextDuty = slot.maxDuty;

      if (half > 0UL) {
        if (cyclePos <= half) {
          // Fade down smoothly from peak (maxDuty) to minDuty (exact reciprocal multiply)
          const uint16_t delta =
              static_cast<uint16_t>(xtensa_asm::asm_fast_div_u32(span * cyclePos + (half >> 1), slot.invHalf));
          nextDuty = slot.maxDuty >= delta ? static_cast<uint16_t>(slot.maxDuty - delta) : slot.minDuty;
        } else {
          // Fade up smoothly from minDuty back to peak (maxDuty) (exact reciprocal multiply)
          const uint32_t rise = cyclePos - half;
          const uint16_t delta =
              static_cast<uint16_t>(xtensa_asm::asm_fast_div_u32(span * rise + (half >> 1), slot.invHalf));
          nextDuty = static_cast<uint16_t>(slot.minDuty + delta);
          if (nextDuty > slot.maxDuty) nextDuty = slot.maxDuty;
        }
      }
      applyHardwareFadeDuty(slot, nextDuty);
      continue;
    }

    // LIGHT_EFFECT_BLINK: advance deadline on fixed phase grid so external work never drifts rhythm.
    slot.nextStepAtMs += slot.intervalMs;
    if (asm_opt::is_timer_expired(now, slot.nextStepAtMs)) {
      slot.nextStepAtMs = now + slot.intervalMs;
    }

    ++slot.halfStepsDone;
    if (slot.repeatLimit > 0U && slot.halfStepsDone >= static_cast<uint16_t>(slot.repeatLimit) * 2U) {
      finishSlot(static_cast<int>(idx), true, static_cast<LightingEffectEndBehavior>(slot.endBehavior));
      continue;
    }

    slot.currentPhaseOn = !slot.currentPhaseOn;
    applyHardwareBlink(slot, slot.currentPhaseOn, true, true);
  }
}

} // namespace uniuno
