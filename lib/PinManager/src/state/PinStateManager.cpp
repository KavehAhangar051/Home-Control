#include "PinStateManager.h"
#include <HwModuleManager.h>
#include <Utilities/logging.h>
#include <Timer/Optimization/TimerAsm.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaPinAsm.h>
#include <Optimization/XtensaRuleAsm.h>

#ifdef ESP32
#include <soc/gpio_struct.h>
#define PIN_STATE_IRAM IRAM_ATTR
#else
#define PIN_STATE_IRAM
#endif

// Minimum duration in milliseconds to filter mechanical button contact bounce (configured via ProjectConfig.h)
static constexpr unsigned long DEBOUNCE_THRESHOLD_MS = ACHAEMENID_DEBOUNCE_THRESHOLD_MS;

#if defined(CONFIG_IDF_TARGET_ESP32S3)
static constexpr int MAX_HW_GPIO_PIN = 49; // ESP32-S3 GPIO 0..48 (GPIO.in1.val covers 32..48)
#else
static constexpr int MAX_HW_GPIO_PIN = 40; // ESP32 Classic GPIO 0..39 (GPIO.in1.val covers 32..39)
#endif

static FORCE_INLINE uint16_t maxScaleForBits(uint8_t bits) {
  const uint16_t clamped = uniuno::xtensa_asm::asm_clamp_u16(bits, MIN_PWM_RESOLUTION, MAX_PWM_RESOLUTION);
  return static_cast<uint16_t>((1UL << clamped) - 1UL);
}

void PinStateManager::compileAnalogRangeCache(const RuleConfig& rule, uint16_t maxScale, uint16_t ruleVersion,
                                              AnalogSlotRangeCache& out) {
  out.ruleVersion = ruleVersion;
  out.maxScale = maxScale;
  const uint8_t count =
      (rule.analogRangeCount <= MAX_ANALOG_RANGE_RULES) ? rule.analogRangeCount : MAX_ANALOG_RANGE_RULES;
  out.count = count;
  uint8_t enabledMask = 0U;
  for (uint8_t r = 0; r < count; ++r) {
    const AnalogRangeRule& rr = rule.analogRanges[r];
    const uint16_t minV = rr.minValue;
    const uint16_t maxV = rr.maxValue;
    const uint16_t hyst = rr.hysteresis;
    const uint16_t exitMin = (minV > hyst) ? static_cast<uint16_t>(minV - hyst) : 0U;
    const uint32_t rawExitMax = static_cast<uint32_t>(maxV) + static_cast<uint32_t>(hyst);
    const uint16_t exitMax = (rawExitMax > maxScale) ? maxScale : static_cast<uint16_t>(rawExitMax);
    out.bounds[r].minVal = minV;
    out.bounds[r].maxVal = maxV;
    out.bounds[r].exitMin = exitMin;
    out.bounds[r].exitMax = exitMax;
    if (rr.enabled) {
      enabledMask |= static_cast<uint8_t>(1U << r);
    }
  }
  out.enabledMask = enabledMask;
}

bool PinStateManager::setEntryState(PinEntry* entry, bool state) {
  if (UNLIKELY(!entry || !entry->active)) {
    return false;
  }

  const int pin = entry->pinNumber;

  // Common local fast-path first (minimizes mispredicted branches on GPIO/PWM toggles)
  if (LIKELY(!entry->isVirtual && !entry->isModuleChannel)) {
    if (entry->hasGpio) {
      entry->gpio.setState(state);
      INFOF("[PinManager] Pin %d -> %s", pin, state ? "ON" : "OFF");
      return true;
    }
    if (entry->hasPwm) {
      entry->pwm.setState(state);
      INFOF("[PinManager] Pin %d (PWM) -> %s (duty=%u/%u)", pin, state ? "ON" : "OFF", entry->pwm.getValue(),
            entry->pwm.getMaxDuty());
      return true;
    }
    return false;
  }

  if (entry->isVirtual) {
    if (entry->type == SegmentType::Output) {
      entry->virtualState = state;
      INFOF("[PinManager] Virtual Pin %d (node=%u rpin=%u) -> %s", pin, entry->nodeId, entry->remotePin,
            state ? "ON" : "OFF");
      return true;
    }
    if (entry->type == SegmentType::AnalogOutput) {
      const uint16_t maxDuty = maxScaleForBits(entry->virt.pwmResolution);
      if (state) {
        const uint16_t restore = (entry->virt.lastNonZeroValue > 0 && entry->virt.lastNonZeroValue <= maxDuty)
                                     ? entry->virt.lastNonZeroValue
                                     : maxDuty;
        entry->virt.analogValue = restore;
        entry->virt.lastNonZeroValue = restore;
        entry->virtualState = true;
      } else {
        entry->virt.analogValue = 0;
        entry->virtualState = false;
      }
      INFOF("[PinManager] Virtual Pin %d PWM (node=%u rpin=%u) -> %s (duty=%u/%u)", pin, entry->nodeId,
            entry->remotePin, state ? "ON" : "OFF", entry->virt.analogValue, maxDuty);
      return true;
    }
    return false;
  }

  if (entry->type == SegmentType::Output) {
    entry->virtualState = state;
    if (LIKELY(_hwModuleManager != nullptr)) {
      _hwModuleManager->writeChannel(entry->nodeId, entry->remotePin, state);
    }
    INFOF("[PinManager] Module Pin %d (mod#%u ch=%u) -> %s", pin, entry->nodeId, entry->remotePin,
          state ? "ON" : "OFF");
    return true;
  }
  return false;
}

bool PinStateManager::setPinState(int pin, bool state) {
  return setEntryState(_registry.getEntryByPin(pin), state);
}

bool PinStateManager::setStateById(const char* id, bool state) {
  return setEntryState(_registry.getEntryByIndex(_registry.findById(id)), state);
}

bool PinStateManager::setEntryAnalogValue(PinEntry* entry, uint16_t value) {
  if (UNLIKELY(!entry || !entry->active)) {
    return false;
  }

  const int pin = entry->pinNumber;

  if (LIKELY(!entry->isVirtual)) {
    if (UNLIKELY(!entry->hasPwm)) {
      return false;
    }
    entry->pwm.setValue(value);
    INFOF("[PinManager] Pin %d PWM -> %u/%u (%u-bit)", pin, entry->pwm.getValue(), entry->pwm.getMaxDuty(),
          entry->pwm.getResolution());
    return true;
  }

  if (UNLIKELY(entry->type != SegmentType::AnalogOutput)) {
    return false;
  }
  const uint16_t maxDuty = maxScaleForBits(entry->virt.pwmResolution);
  const uint16_t clamped = uniuno::xtensa_asm::asm_clamp_u16(value, 0U, maxDuty);
  entry->virt.analogValue = clamped;
  if (clamped > 0U) {
    entry->virt.lastNonZeroValue = clamped;
  }
  entry->virtualState = (clamped > 0U);
  INFOF("[PinManager] Virtual Pin %d PWM (node=%u rpin=%u) -> %u/%u (%u-bit)", pin, entry->nodeId, entry->remotePin,
        clamped, maxDuty, entry->virt.pwmResolution);
  return true;
}

bool PinStateManager::setPinAnalogValue(int pin, uint16_t value) {
  return setEntryAnalogValue(_registry.getEntryByPin(pin), value);
}

bool PinStateManager::setAnalogValueById(const char* id, uint16_t value) {
  return setEntryAnalogValue(_registry.getEntryByIndex(_registry.findById(id)), value);
}

bool PinStateManager::readAnalogInputNow(int pin, AdcSampleResult& outResult) {
  PinEntry* entry = _registry.getEntryByPin(pin);
  if (UNLIKELY(!entry || !entry->active || entry->type != SegmentType::AnalogInput)) {
    outResult = AdcSampleResult();
    return false;
  }

  if (UNLIKELY(entry->isVirtual)) {
    outResult = AdcSampleResult();
    outResult.sampled = true;
    outResult.value = entry->virt.analogValue;
    outResult.thresholdState = entry->lastInputState;
    outResult.valueChanged = false;
    outResult.thresholdChanged = false;
    return true;
  }

  if (UNLIKELY(!entry->hasAdc)) {
    outResult = AdcSampleResult();
    return false;
  }

  // Safely preempt any background SAR1 async burst so hardware registers never collide
  if (_activeAdcSlot >= 0 && _activeAdcSlot < static_cast<int8_t>(_numAnalogInputs)) {
    PinEntry* activeEntry = _analogEntries[_activeAdcSlot];
    if (activeEntry && activeEntry->hasAdc) {
      activeEntry->adc.abortAsyncBurst();
    }
    _activeAdcSlot = -1;
  }

  const unsigned long now = millis();
  outResult = entry->adc.readNow(now);
  if (outResult.thresholdChanged) {
    entry->stateStartTime = now;
  }
  entry->lastInputState = outResult.thresholdState;
  _hasAnalogSchedule = 0U; // Recompute earliest deadline on next loop tick
  return outResult.sampled;
}

bool PinStateManager::injectVirtualInputState(int pin, bool state, unsigned long& outDurationSec, RuleConfig& outRule) {
  outDurationSec = 0;
  outRule.reset();

  PinEntry* entry = _registry.getEntryByPin(pin);
  if (UNLIKELY(!entry || !entry->active || !entry->isVirtual || entry->type != SegmentType::Input)) {
    return false;
  }
  if (entry->lastInputState == state) {
    return false;
  }

  const unsigned long now = millis();
  if (entry->stateStartTime > 0 && now > entry->stateStartTime) {
    outDurationSec = uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(now - entry->stateStartTime));
  }
  entry->stateStartTime = now;
  entry->lastDebounceTime = now;
  entry->lastInputState = state;
  entry->virtualState = state;
  outRule = entry->getRuleRef();
  return true;
}

bool PinStateManager::injectVirtualAnalogInput(int pin, uint16_t rawValue, AnalogInputChange& outChange,
                                               RuleConfig& outRule) {
  outChange = AnalogInputChange{};
  outRule.reset();

  PinEntry* entry = _registry.getEntryByPin(pin);
  if (UNLIKELY(!entry || !entry->active || !entry->isVirtual || entry->type != SegmentType::AnalogInput)) {
    return false;
  }

  const uint16_t maxScale = maxScaleForBits(entry->virt.adcResolution);
  const uint16_t clamped = uniuno::xtensa_asm::asm_clamp_u16(rawValue, 0U, maxScale);
  const uint16_t prevValue = entry->virt.analogValue;
  const uint16_t diff = uniuno::xtensa_asm::asm_abs_diff_u16(clamped, prevValue);
  const bool valueChanged =
      (diff >= entry->virt.adcDeltaThreshold) || (clamped != prevValue && (clamped == 0U || clamped == maxScale));

  bool nextThresholdState = entry->lastInputState;
  if (entry->virt.adcHighThreshold > 0U) {
    if (!entry->lastInputState && clamped >= entry->virt.adcHighThreshold) {
      nextThresholdState = true;
    } else if (entry->lastInputState && clamped <= entry->virt.adcLowThreshold) {
      nextThresholdState = false;
    }
  }
  const bool thresholdChanged = (nextThresholdState != entry->lastInputState);

  unsigned long durationSec = 0;
  if (thresholdChanged) {
    const unsigned long now = millis();
    if (entry->stateStartTime > 0 && now > entry->stateStartTime) {
      durationSec = uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(now - entry->stateStartTime));
    }
    entry->stateStartTime = now;
    entry->lastInputState = nextThresholdState;
  }

  entry->virt.analogValue = clamped;

  const RuleConfig& entryRule = entry->getRuleRef();
  bool rangeMaskChanged = false;
  if (entryRule.active && entryRule.analogRangeCount > 0U) {
    const uint8_t prevMask = entry->analogRangeActiveMask;
    uint8_t nextMask = 0U;
    const uint8_t count =
        (entryRule.analogRangeCount <= MAX_ANALOG_RANGE_RULES) ? entryRule.analogRangeCount : MAX_ANALOG_RANGE_RULES;
    for (uint8_t r = 0; r < count; ++r) {
      const AnalogRangeRule& rr = entryRule.analogRanges[r];
      if (!rr.enabled) continue;
      const bool wasIn = ((prevMask >> r) & 1U) != 0U;
      if (uniuno::xtensa_asm::asm_range_eval(clamped, rr.minValue, rr.maxValue, rr.hysteresis, maxScale, wasIn)) {
        nextMask |= static_cast<uint8_t>(1U << r);
      }
    }
    rangeMaskChanged = (nextMask != prevMask);
  }

  if (!valueChanged && !thresholdChanged && !rangeMaskChanged) {
    return false;
  }

  outChange.pin = entry->pinNumber;
  outChange.durationSec = durationSec;
  outChange.value = clamped;
  outChange.resolution = entry->virt.adcResolution;
  outChange.valueChanged = valueChanged;
  outChange.thresholdChanged = thresholdChanged;
  outChange.thresholdState = nextThresholdState;
  outChange.rangeMaskChanged = rangeMaskChanged;
  outRule = entryRule;
  return true;
}

void PinStateManager::rebuildInputCache() {
  // Abort any in-flight async SAR1 burst before mutating the cached pointer table
  if (_activeAdcSlot >= 0 && _activeAdcSlot < static_cast<int8_t>(_numAnalogInputs)) {
    PinEntry* activeEntry = _analogEntries[_activeAdcSlot];
    if (activeEntry && activeEntry->hasAdc) {
      activeEntry->adc.abortAsyncBurst();
    }
  }

  _numInputs = 0;
  _numAnalogInputs = 0;
  _inputMask0_31 = 0;
  _inputMask32_39 = 0;
  _lastInputs0_31 = 0;
  _lastInputs32_39 = 0;
  _inputBankFlags = 0;
  _nextAnalogSampleTime = 0;
  _lastAnalogGateCycle = 0;
  _activeAdcStartCycle = 0;
  _activeAdcSlot = -1;
  _analogRoundRobin = 0;
  _hasAnalogSchedule = 0U;

  for (uint8_t i = 0; i < MAX_ANALOG_SLOTS; ++i) {
    _analogEntries[i] = nullptr;
    _analogRangeCache[i].reset();
  }

  // O(active_pins) scan via Xtensa nsau active bitmask (skips all empty registry slots)
  uint64_t activeMask = _registry.getActiveMask();
  while (activeMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(activeMask);
    PinEntry* entry = _registry.getEntryByIndexUnchecked(i);
    if (!entry->active || entry->isVirtual || entry->isModuleChannel) continue;

    if (entry->type == SegmentType::Input) {
      _inputIndices[_numInputs++] = i;
      const int pin = entry->pinNumber;
      if (pin < 32) {
        const uint32_t bit = (1UL << pin);
        _inputMask0_31 |= bit;
        if (entry->lastInputState) _lastInputs0_31 |= bit;
      } else if (pin < MAX_HW_GPIO_PIN) {
        const uint32_t bit = (1UL << (pin - 32));
        _inputMask32_39 |= bit;
        if (entry->lastInputState) _lastInputs32_39 |= bit;
      }
    } else if (entry->type == SegmentType::AnalogInput && entry->hasAdc && _numAnalogInputs < MAX_ANALOG_SLOTS) {
      const uint8_t slot = _numAnalogInputs++;
      _analogEntries[slot] = entry;
      const RuleConfig& r = entry->getRuleRef();
      if (r.active && r.analogRangeCount > 0U) {
        compileAnalogRangeCache(r, entry->adc.getMaxValue(), entry->ruleVersion, _analogRangeCache[slot]);
      }
    }
  }

  _inputBankFlags =
      static_cast<uint8_t>(((_inputMask0_31 != 0U) ? 1U : 0U) | ((_inputMask32_39 != 0U) ? 2U : 0U));

  // Pre-calculate round-robin lookup table (fits in L1 cache, zero modulo in hot path)
  for (uint8_t start = 0; start < MAX_ANALOG_SLOTS; ++start) {
    for (uint8_t step = 0; step < MAX_ANALOG_SLOTS; ++step) {
      _analogSlotOrder[start][step] =
          (_numAnalogInputs > 0U) ? static_cast<uint8_t>((start + step) % _numAnalogInputs) : 0U;
    }
  }
}

/**
 * @brief Hardware bit-scan input processor (O(changed_pins)).
 * Consumes pre-sampled GPIO snapshots and diff bitmasks directly from pollInputsChanged()
 * so APB GPIO.in / GPIO.in1.val registers are NEVER read twice on an edge.
 * Uses Xtensa `nsau` bit-pop (`asm_pop_lsb32`) and branchless shadow-mask updates.
 */
HOT_PATH PIN_STATE_IRAM void PinStateManager::processInputsChanged(
    uint32_t current0_31, uint32_t current32_39, uint32_t changed0_31, uint32_t changed32_39,
    const uniuno::StaticFunction<void, int, bool, unsigned long, const RuleConfig&>& onInputChanged) {
  if (UNLIKELY(_numInputs == 0U)) return;

#ifdef ESP32
  if (LIKELY((changed0_31 | changed32_39) == 0U)) {
    return;
  }

  const unsigned long currentMillis = millis();

  auto handleTransition = [&](int pin, bool currentState) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (UNLIKELY(!entry)) return;

    // Software Debounce: Ignore mechanical bounces under threshold with branchless asm comparison
    if (!uniuno::asm_opt::is_timer_expired(currentMillis, entry->lastDebounceTime + DEBOUNCE_THRESHOLD_MS)) {
      return;
    }

    entry->lastDebounceTime = currentMillis;

    // Compute hold duration using fast ~4-cycle reciprocal multiply (avoids ~40-cycle software division)
    unsigned long durationSec = 0;
    if (entry->stateStartTime > 0 && currentMillis > entry->stateStartTime) {
      durationSec = uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(currentMillis - entry->stateStartTime));
    }
    entry->stateStartTime = currentMillis;
    entry->lastInputState = currentState;

    // Branchless shadow bitmask update (zero branch mispredict on state polarity)
    if (LIKELY(pin < 32)) {
      uniuno::xtensa_asm::asm_update_shadow_bit(_lastInputs0_31, static_cast<uint32_t>(pin), currentState);
    } else if (pin < MAX_HW_GPIO_PIN) {
      uniuno::xtensa_asm::asm_update_shadow_bit(_lastInputs32_39, static_cast<uint32_t>(pin - 32), currentState);
    }

    if (LIKELY(static_cast<bool>(onInputChanged))) {
      onInputChanged(pin, currentState, durationSec, entry->getRuleRef());
    }
  };

  // O(changed_pins): Process ONLY pins whose hardware bit actually flipped via Xtensa nsau
  while (changed0_31 != 0U) {
    const uint8_t pin = uniuno::xtensa_asm::asm_pop_lsb32(changed0_31);
    handleTransition(static_cast<int>(pin), uniuno::asm_opt::test_bitmap_bit(current0_31, pin));
  }

  while (changed32_39 != 0U) {
    const uint8_t bitIdx = uniuno::xtensa_asm::asm_pop_lsb32(changed32_39);
    handleTransition(32 + static_cast<int>(bitIdx), uniuno::asm_opt::test_bitmap_bit(current32_39, bitIdx));
  }
#else
  (void)current0_31;
  (void)current32_39;
  (void)changed0_31;
  (void)changed32_39;
  const unsigned long currentMillis = millis();

  for (uint8_t i = 0; i < _numInputs; i++) {
    const uint8_t idx = _inputIndices[i];
    PinEntry* entry = _registry.getEntryByIndexUnchecked(idx);

    const int pin = entry->pinNumber;
    const bool currentState = digitalRead(pin) == HIGH;

    if (currentState != entry->lastInputState) {
      if (!uniuno::asm_opt::is_timer_expired(currentMillis, entry->lastDebounceTime + DEBOUNCE_THRESHOLD_MS)) {
        continue;
      }

      entry->lastDebounceTime = currentMillis;

      unsigned long durationSec = 0;
      if (entry->stateStartTime > 0 && currentMillis > entry->stateStartTime) {
        durationSec = uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(currentMillis - entry->stateStartTime));
      }
      entry->stateStartTime = currentMillis;
      entry->lastInputState = currentState;

      if (onInputChanged) {
        onInputChanged(pin, currentState, durationSec, entry->getRuleRef());
      }
    }
  }
#endif
}

HOT_PATH PIN_STATE_IRAM void PinStateManager::processInputs(
    const uniuno::StaticFunction<void, int, bool, unsigned long, const RuleConfig&>& onInputChanged) {
  uint32_t cur0, cur1, diff0, diff1;
  if (UNLIKELY(pollInputsChanged(cur0, cur1, diff0, diff1))) {
    processInputsChanged(cur0, cur1, diff0, diff1, onInputChanged);
  }
}

/**
 * @brief Non-blocking pipelined SAR1 ADC1 analog input scheduler.
 *
 * Optimization highlights:
 * - Single cached `millis()` across burst-completion (Phase 1) and next-burst scheduling (Phase 2).
 * - Precompiled 48-byte `AnalogSlotRangeCache` + zero-overhead-loop Xtensa `asm_eval_range_batch`
 *   (2 L1 cache lines vs 52 cache lines of raw AnalogRangeRule on every sample).
 * - Recomputes earliest next deadline so idle loop() ticks stay in the 3-cycle CCOUNT gate.
 */
HOT_PATH PIN_STATE_IRAM void PinStateManager::processAnalogInputs(
    const uniuno::StaticFunction<void, const AnalogInputChange&, const RuleConfig&>& onAnalogChanged) {
  if (UNLIKELY(_numAnalogInputs == 0U)) return;

  auto emitAnalogResult = [&](uint8_t slotIdx, PinEntry* entry, const AdcSampleResult& res, unsigned long nowMs) {
    if (UNLIKELY(!res.sampled)) return;

    unsigned long durationSec = 0;
    if (UNLIKELY(res.thresholdChanged)) {
      if (entry->stateStartTime > 0 && nowMs > entry->stateStartTime) {
        durationSec = uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(nowMs - entry->stateStartTime));
      }
      entry->stateStartTime = nowMs;
      entry->lastInputState = res.thresholdState;
    }

    // Zero-overhead-loop Xtensa batch check over 48 contiguous bytes (2 cache lines vs 52 cache lines)
    const RuleConfig& entryRule = entry->getRuleRef();
    bool rangeMaskChanged = false;
    if (entryRule.active && entryRule.analogRangeCount > 0U) {
      const uint16_t maxScale = entry->adc.getMaxValue();
      AnalogSlotRangeCache& slotCache = _analogRangeCache[slotIdx];
      if (UNLIKELY(slotCache.ruleVersion != entry->ruleVersion || slotCache.maxScale != maxScale)) {
        compileAnalogRangeCache(entryRule, maxScale, entry->ruleVersion, slotCache);
      }
      const uint8_t prevMask = entry->analogRangeActiveMask;
      const uint8_t nextMask = uniuno::xtensa_asm::asm_eval_range_batch(res.value, slotCache.bounds, slotCache.count,
                                                                         slotCache.enabledMask, prevMask);
      rangeMaskChanged = (nextMask != prevMask);
    }

    if ((res.valueChanged || res.thresholdChanged || rangeMaskChanged) && LIKELY(static_cast<bool>(onAnalogChanged))) {
      AnalogInputChange change;
      change.pin = entry->pinNumber;
      change.durationSec = durationSec;
      change.value = res.value;
      change.resolution = entry->adc.getResolution();
      change.valueChanged = res.valueChanged;
      change.thresholdChanged = res.thresholdChanged;
      change.thresholdState = res.thresholdState;
      change.rangeMaskChanged = rangeMaskChanged;
      onAnalogChanged(change, entryRule);
    }
  };

#ifdef ESP32
  unsigned long currentMillis = 0UL;
  bool hasCurrentMillis = false;

  // Phase 1: If a SAR1 hardware burst is currently in flight, service it without stalling!
  if (_activeAdcSlot >= 0) {
    if (UNLIKELY(_activeAdcSlot >= static_cast<int8_t>(_numAnalogInputs))) {
      _activeAdcSlot = -1;
    } else {
      const uint8_t completedSlot = static_cast<uint8_t>(_activeAdcSlot);
      PinEntry* activeEntry = _analogEntries[completedSlot];
      if (UNLIKELY(!activeEntry || !activeEntry->active || !activeEntry->hasAdc)) {
        _activeAdcSlot = -1;
      } else {
        AdcSampleResult res;
        currentMillis = millis();
        hasCurrentMillis = true;
        if (!activeEntry->adc.pollAsyncBurst(currentMillis, res)) {
          // Still converting or next oversample launched -> keep _activeAdcStartCycle fresh
          _activeAdcStartCycle = uniuno::asm_opt::get_cpu_cycle_count();
          return;
        }

        // Burst finished (4/4 oversamples + branchless DSP complete!)
        _activeAdcSlot = -1;
        emitAnalogResult(completedSlot, activeEntry, res, currentMillis);
        // Fall through to immediately start any other overdue channel or update next deadline
      }
    }
  }

  // Phase 2: Find next due channel (round-robin) and launch non-blocking SAR1 burst (~4 cycles)
  if (!hasCurrentMillis) {
    currentMillis = millis();
  }
  uint8_t hasNext = 0U;
  unsigned long earliestNext = 0;
  int8_t dueSlot = -1;

  for (uint8_t step = 0; step < _numAnalogInputs; ++step) {
    const uint8_t slot = _analogSlotOrder[_analogRoundRobin][step];
    PinEntry* entry = _analogEntries[slot];
    if (UNLIKELY(!entry || !entry->active || !entry->hasAdc)) continue;

    const unsigned long nextDue = entry->adc.getLastSampleTime() + entry->adc.getSampleIntervalMs();
    if (dueSlot < 0 && uniuno::asm_opt::is_timer_expired(currentMillis, nextDue)) {
      dueSlot = static_cast<int8_t>(slot);
      _analogRoundRobin = _analogSlotOrder[slot][1];
    }

    if (hasNext == 0U || static_cast<long>(nextDue - earliestNext) < 0) {
      earliestNext = nextDue;
      hasNext = 1U;
    }
  }

  if (dueSlot >= 0) {
    PinEntry* dueEntry = _analogEntries[dueSlot];
    if (LIKELY(dueEntry->adc.startAsyncBurst())) {
      _activeAdcSlot = dueSlot;
      _activeAdcStartCycle = uniuno::asm_opt::get_cpu_cycle_count();
      return;
    }
  }

  _nextAnalogSampleTime = earliestNext;
  _hasAnalogSchedule = hasNext;
  _lastAnalogGateCycle = uniuno::asm_opt::get_cpu_cycle_count();
#else
  // Deterministic synchronous path for native host unit tests
  const unsigned long currentMillis = millis();
  uint8_t hasNext = 0U;
  unsigned long earliestNext = 0;

  for (uint8_t i = 0; i < _numAnalogInputs; ++i) {
    PinEntry* entry = _analogEntries[i];
    if (UNLIKELY(!entry || !entry->active || !entry->hasAdc)) continue;

    const AdcSampleResult res = entry->adc.sample(currentMillis);
    const unsigned long nextDue = entry->adc.getLastSampleTime() + entry->adc.getSampleIntervalMs();
    if (hasNext == 0U || static_cast<long>(nextDue - earliestNext) < 0) {
      earliestNext = nextDue;
      hasNext = 1U;
    }

    emitAnalogResult(i, entry, res, currentMillis);
  }

  _nextAnalogSampleTime = earliestNext;
  _hasAnalogSchedule = hasNext;
#endif
}
