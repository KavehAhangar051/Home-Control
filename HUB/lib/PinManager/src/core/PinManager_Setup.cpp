#include "../PinManager.h"
#include <BoardGpio.h>
#include <HwModuleManager.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaPinAsm.h>
#include <Utilities/logging.h>
#include <Timer/Timer.h>

bool PinManager::addSegment(const char* id, SegmentType type, int pin, int autoOffDelay, const RuleConfig& rule,
                            uint8_t pwmResolution, uint16_t pwmFrequency, uint8_t adcResolution,
                            uint16_t adcSampleIntervalMs, uint16_t adcDeltaThreshold, uint16_t adcHighThreshold,
                            uint16_t adcLowThreshold) {
  if (id == nullptr || id[0] == '\0') {
    WARNING("[PinManager] Segment ID is empty.");
    return false;
  }
  if (!isLocalGpioPin(pin) || !uniuno::isBoardGpioAvailable(pin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Pin {:d} is unavailable as a local GPIO."), pin);
    return false;
  }
  if (type == SegmentType::AnalogOutput && !GpioPwm::isValidPwmPin(pin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Pin {:d} is not a valid PWM output pin (flash or input-only)."), pin);
    return false;
  }
  if (type == SegmentType::AnalogInput && !GpioAdc::isValidAdcPin(pin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Pin {:d} is not a valid WiFi-safe ADC1 pin on this board."), pin);
    return false;
  }
  if (_registry.findById(id) >= 0) {
    WARNINGF(FMT_COMPILE("[PinManager] Segment '{}' already exists."), id);
    return false;
  }
  if (_registry.getEntryByPin(pin) != nullptr) {
    WARNINGF(FMT_COMPILE("[PinManager] Pin {:d} already in use."), pin);
    return false;
  }
  const int slot = _registry.findEmptySlot();
  if (slot < 0) {
    WARNING("[PinManager] No empty slot for new segment.");
    return false;
  }

  PinEntry* entry = _registry.getEntryByIndex(slot);
  if (!entry) return false;

  entry->hasGpio = false;
  entry->hasPwm = false;
  entry->hasAdc = false;
  entry->isVirtual = false;
  entry->isModuleChannel = false;
  entry->virtualState = false;
  entry->nodeId = AUX_NODE_ID_LOCAL;
  entry->remotePin = REMOTE_PIN_UNSET;
  entry->lastInputState = false;

  if (type == SegmentType::AnalogOutput) {
    new (&entry->pwm) GpioPwm();
    entry->pwm.configure(static_cast<int8_t>(pin), pwmResolution, pwmFrequency);
    if (!entry->pwm.begin()) {
      WARNINGF(FMT_COMPILE("[PinManager] Failed to attach LEDC PWM on pin {:d} (no free channel or invalid pin)."),
               pin);
      return false;
    }
    entry->hasPwm = true;
  } else if (type == SegmentType::AnalogInput) {
    new (&entry->adc) GpioAdc();
    entry->adc.configure(static_cast<int8_t>(pin), adcResolution, adcSampleIntervalMs, adcDeltaThreshold,
                         adcHighThreshold, adcLowThreshold);
    if (!entry->adc.begin()) {
      WARNINGF(FMT_COMPILE("[PinManager] Failed to initialize ADC1 on pin {:d}."), pin);
      return false;
    }
    entry->hasAdc = true;
    entry->lastInputState = entry->adc.getThresholdState();
  } else if (type == SegmentType::Input) {
    pinMode(pin, INPUT_PULLUP);
    entry->lastInputState = digitalRead(pin) == HIGH;
  } else {
    new (&entry->gpio) GpioSwitch();
    entry->gpio.setPin(pin);
    // GpioSwitch starts in a known OFF state; live output state is not restored from NVS.
    entry->gpio.begin();
    entry->hasGpio = true;
  }

  _registry.setSegmentId(slot, id);
  entry->type = type;
  entry->pinNumber = static_cast<int8_t>(pin);
  entry->autoOffDelay = static_cast<uint16_t>(autoOffDelay < 0 ? 0 : autoOffDelay);
  _timerManager.clearEntryTimers(entry);
  entry->pendingRuleActionState = false;
  entry->pendingRuleActionAnalogValue = RULE_ANALOG_VALUE_UNSET;
  entry->isHandled = false;
  entry->clickCount = 0;
  entry->clickPolarity = false;
  entry->lastClickTimeMs = 0;
  entry->analogRangeActiveMask = 0;
  entry->setRule(rule);
  if (type == SegmentType::AnalogInput && entry->hasAdc && rule.active && rule.analogRangeCount > 0) {
    // Seed initial range membership from boot baseline so power-on never fires spurious enter events
    const uint16_t baseline = entry->adc.getValue();
    const uint16_t maxScale = entry->adc.getMaxValue();
    const uint8_t count =
        rule.analogRangeCount <= MAX_ANALOG_RANGE_RULES ? rule.analogRangeCount : MAX_ANALOG_RANGE_RULES;
    uint8_t mask = 0;
    for (uint8_t r = 0; r < count; ++r) {
      const AnalogRangeRule& rr = rule.analogRanges[r];
      if (rr.enabled && !rr.triggerOnBoot &&
          uniuno::xtensa_asm::asm_range_eval(baseline, rr.minValue, rr.maxValue, rr.hysteresis, maxScale, false)) {
        mask |= static_cast<uint8_t>(1U << r);
      }
    }
    entry->analogRangeActiveMask = mask;
  }
  const unsigned long now = millis();
  entry->stateStartTime = now;
  entry->lastDebounceTime = now;
  entry->resetInputEvents();

  entry->active = true;
  _registry.mapPin(pin, slot);

  if (type == SegmentType::AnalogOutput) {
    INFOF(FMT_COMPILE("[PinManager] Added segment '{}' on pin {:d} (Type: analog_output, {:d}-bit @ {:d}Hz)"), id, pin,
          entry->pwm.getResolution(), entry->pwm.getFrequency());
  } else if (type == SegmentType::AnalogInput) {
    INFOF(FMT_COMPILE("[PinManager] Added segment '{}' on pin {:d} (Type: analog_input, {:d}-bit sint={:d}ms "
                      "delta={:d} ath={:d} atl={:d} ranges={:d})"),
          id, pin, entry->adc.getResolution(), entry->adc.getSampleIntervalMs(), entry->adc.getDeltaThreshold(),
          entry->adc.getHighThreshold(), entry->adc.getLowThreshold(),
          static_cast<unsigned int>(entry->getRuleRef().analogRangeCount));
  } else {
    INFOF(FMT_COMPILE("[PinManager] Added segment '{}' on pin {:d} (Type: {})"), id, pin,
          (type == SegmentType::Input ? "input" : "output"));
  }
  _stateManager.rebuildInputCache();
  return true;
}

bool PinManager::upsertSegment(const char* id, SegmentType type, int pin, int autoOffDelay, const RuleConfig& rule,
                               uint8_t pwmResolution, uint16_t pwmFrequency, uint8_t adcResolution,
                               uint16_t adcSampleIntervalMs, uint16_t adcDeltaThreshold, uint16_t adcHighThreshold,
                               uint16_t adcLowThreshold) {
  // Validate incoming parameters BEFORE removing any existing segment so invalid
  // commands can never destroy a valid live registration.
  if (id == nullptr || id[0] == '\0') {
    WARNING("[PinManager] Segment ID is empty.");
    return false;
  }
  if (!isLocalGpioPin(pin) || !uniuno::isBoardGpioAvailable(pin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Pin {:d} is unavailable as a local GPIO."), pin);
    return false;
  }
  if (type == SegmentType::AnalogOutput && !GpioPwm::isValidPwmPin(pin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Pin {:d} is not a valid PWM output pin (flash or input-only)."), pin);
    return false;
  }
  if (type == SegmentType::AnalogInput && !GpioAdc::isValidAdcPin(pin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Pin {:d} is not a valid WiFi-safe ADC1 pin on this board."), pin);
    return false;
  }

  const int existingPinIdx = _registry.findIndexByPin(pin);
  const int existingIdIdx = _registry.findById(id);

  if (existingPinIdx < 0 && existingIdIdx < 0 && _registry.findEmptySlot() < 0) {
    WARNING("[PinManager] No empty slot for new segment.");
    return false;
  }

  if (existingPinIdx >= 0) {
    const PinEntry* existing = _registry.getEntryByIndexConst(existingPinIdx);
    if (existing) {
      INFOF(FMT_COMPILE("[PinManager] Replacing existing segment '{}' on pin {:d} with id '{}'"),
            _registry.getSegmentId(existingPinIdx), pin, id);
    }
    removeSegmentByIndex(existingPinIdx);
  }

  if (existingIdIdx >= 0 && existingIdIdx != existingPinIdx) {
    const PinEntry* moved = _registry.getEntryByIndexConst(existingIdIdx);
    if (moved && moved->active) {
      INFOF(FMT_COMPILE("[PinManager] Moving segment '{}' from pin {:d} to pin {:d}"), id, moved->pinNumber, pin);
      removeSegmentByIndex(existingIdIdx);
    }
  }

  return addSegment(id, type, pin, autoOffDelay, rule, pwmResolution, pwmFrequency, adcResolution, adcSampleIntervalMs,
                    adcDeltaThreshold, adcHighThreshold, adcLowThreshold);
}

bool PinManager::addVirtualSegment(const char* id, SegmentType type, int virtualPin, uint8_t nodeId, uint8_t remotePin,
                                   int autoOffDelay, const RuleConfig& rule, uint8_t pwmResolution,
                                   uint16_t pwmFrequency, uint8_t adcResolution, uint16_t adcSampleIntervalMs,
                                   uint16_t adcDeltaThreshold, uint16_t adcHighThreshold, uint16_t adcLowThreshold) {
  if (id == nullptr || id[0] == '\0') {
    WARNING("[PinManager] Virtual segment ID is empty.");
    return false;
  }
  if (!isVirtualPin(virtualPin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Virtual pin {:d} out of range ({:d}..{:d})."), virtualPin, VIRTUAL_PIN_MIN,
             VIRTUAL_PIN_MAX);
    return false;
  }
  if (!isValidAuxNodeId(nodeId)) {
    WARNINGF(FMT_COMPILE("[PinManager] Invalid auxiliary nodeId {:d} for virtual segment '{}'."), nodeId, id);
    return false;
  }
  if (!isValidAuxRemotePin(remotePin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Invalid remote GPIO {:d} for virtual segment '{}'."), remotePin, id);
    return false;
  }
  if (_registry.findById(id) >= 0) {
    WARNINGF(FMT_COMPILE("[PinManager] Virtual segment '{}' already exists."), id);
    return false;
  }
  if (_registry.getEntryByPin(virtualPin) != nullptr) {
    WARNINGF(FMT_COMPILE("[PinManager] Virtual pin {:d} already in use."), virtualPin);
    return false;
  }
  if (_registry.findVirtualByNodeAndRemotePin(nodeId, remotePin) >= 0) {
    WARNINGF(FMT_COMPILE("[PinManager] Remote pin {:d} on node #{:d} already bound to another virtual segment."),
             remotePin, nodeId);
    return false;
  }

  const int slot = _registry.findEmptySlot();
  if (slot < 0) {
    WARNING("[PinManager] No empty slot for new virtual segment.");
    return false;
  }

  PinEntry* entry = _registry.getEntryByIndex(slot);
  if (!entry) return false;

  const uint8_t clampedPwmRes =
      static_cast<uint8_t>(uniuno::xtensa_asm::asm_clamp_u16(pwmResolution, MIN_PWM_RESOLUTION, MAX_PWM_RESOLUTION));
  const uint16_t clampedPwmFreq = uniuno::xtensa_asm::asm_clamp_u16(pwmFrequency, MIN_PWM_FREQUENCY, MAX_PWM_FREQUENCY);
  const uint8_t clampedAdcRes =
      static_cast<uint8_t>(uniuno::xtensa_asm::asm_clamp_u16(adcResolution, MIN_ADC_RESOLUTION, MAX_ADC_RESOLUTION));
  const uint16_t maxAdcVal = static_cast<uint16_t>((1UL << clampedAdcRes) - 1UL);
  const uint16_t clampedSint =
      uniuno::xtensa_asm::asm_clamp_u16(adcSampleIntervalMs, MIN_ADC_SAMPLE_INTERVAL_MS, MAX_ADC_SAMPLE_INTERVAL_MS);
  const uint16_t clampedDelta =
      uniuno::xtensa_asm::asm_clamp_u16(adcDeltaThreshold, MIN_ADC_DELTA_THRESHOLD, maxAdcVal);
  const uint16_t clampedAth = uniuno::xtensa_asm::asm_clamp_u16(adcHighThreshold, 0U, maxAdcVal);
  const uint16_t clampedAtl =
      (clampedAth == 0U) ? 0U : uniuno::xtensa_asm::asm_clamp_u16(adcLowThreshold, 0U, clampedAth);

  // Virtual segments NEVER touch local ESP32 GPIO, LEDC, or SAR1 ADC hardware registers.
  entry->hasGpio = false;
  entry->hasPwm = false;
  entry->hasAdc = false;
  entry->isVirtual = true;
  entry->isModuleChannel = false;
  entry->virtualState = false;
  entry->lastInputState = false;
  entry->nodeId = nodeId;
  entry->remotePin = remotePin;
  entry->virt = VirtualPinState{};
  entry->virt.analogValue = 0;
  entry->virt.lastNonZeroValue = static_cast<uint16_t>((1UL << clampedPwmRes) - 1UL);
  entry->virt.pwmResolution = clampedPwmRes;
  entry->virt.pwmFrequency = clampedPwmFreq;
  entry->virt.adcResolution = clampedAdcRes;
  entry->virt.adcSampleIntervalMs = clampedSint;
  entry->virt.adcDeltaThreshold = clampedDelta;
  entry->virt.adcHighThreshold = clampedAth;
  entry->virt.adcLowThreshold = clampedAtl;

  _registry.setSegmentId(slot, id);
  entry->type = type;
  entry->pinNumber = static_cast<int8_t>(virtualPin);
  entry->autoOffDelay = static_cast<uint16_t>(autoOffDelay < 0 ? 0 : autoOffDelay);
  _timerManager.clearEntryTimers(entry);
  entry->pendingRuleActionState = false;
  entry->pendingRuleActionAnalogValue = RULE_ANALOG_VALUE_UNSET;
  entry->isHandled = false;
  entry->clickCount = 0;
  entry->clickPolarity = false;
  entry->lastClickTimeMs = 0;
  entry->analogRangeActiveMask = 0;
  entry->setRule(rule);
  const unsigned long now = millis();
  entry->stateStartTime = now;
  entry->lastDebounceTime = now;
  entry->resetInputEvents();

  entry->active = true;
  _registry.mapPin(virtualPin, slot);

  INFOF(FMT_COMPILE("[PinManager] Added VIRTUAL segment '{}' vpin={:d} -> node#{:d} rpin={:d} (type={})"), id,
        virtualPin, nodeId, remotePin, segmentTypeToString(type));
  return true;
}

bool PinManager::upsertVirtualSegment(const char* id, SegmentType type, int virtualPin, uint8_t nodeId,
                                      uint8_t remotePin, int autoOffDelay, const RuleConfig& rule,
                                      uint8_t pwmResolution, uint16_t pwmFrequency, uint8_t adcResolution,
                                      uint16_t adcSampleIntervalMs, uint16_t adcDeltaThreshold,
                                      uint16_t adcHighThreshold, uint16_t adcLowThreshold) {
  if (id == nullptr || id[0] == '\0' || !isVirtualPin(virtualPin) || !isValidAuxNodeId(nodeId) ||
      !isValidAuxRemotePin(remotePin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Rejected virtual segment upsert (vpin={:d} node={:d} rpin={:d})."), virtualPin,
             nodeId, remotePin);
    return false;
  }

  const int existingPinIdx = _registry.findIndexByPin(virtualPin);
  const int existingIdIdx = _registry.findById(id);
  const int existingRemoteIdx = _registry.findVirtualByNodeAndRemotePin(nodeId, remotePin);

  if (existingPinIdx < 0 && existingIdIdx < 0 && existingRemoteIdx < 0 && _registry.findEmptySlot() < 0) {
    WARNING("[PinManager] No empty slot for new virtual segment.");
    return false;
  }

  if (existingPinIdx >= 0) {
    removeSegmentByIndex(existingPinIdx);
  }
  if (existingIdIdx >= 0 && existingIdIdx != existingPinIdx) {
    const PinEntry* moved = _registry.getEntryByIndexConst(existingIdIdx);
    if (moved && moved->active) {
      removeSegmentByIndex(existingIdIdx);
    }
  }
  if (existingRemoteIdx >= 0 && existingRemoteIdx != existingPinIdx && existingRemoteIdx != existingIdIdx) {
    const PinEntry* dupRemote = _registry.getEntryByIndexConst(existingRemoteIdx);
    if (dupRemote && dupRemote->active) {
      removeSegmentByIndex(existingRemoteIdx);
    }
  }

  return addVirtualSegment(id, type, virtualPin, nodeId, remotePin, autoOffDelay, rule, pwmResolution, pwmFrequency,
                           adcResolution, adcSampleIntervalMs, adcDeltaThreshold, adcHighThreshold, adcLowThreshold);
}

bool PinManager::addModuleChannelSegment(const char* id, SegmentType type, int virtualPin, uint8_t moduleId,
                                         uint8_t channel, int autoOffDelay, const RuleConfig& rule) {
  if (id == nullptr || id[0] == '\0') {
    WARNING("[PinManager] Module segment ID is empty.");
    return false;
  }
  if (type != SegmentType::Output) {
    WARNINGF(FMT_COMPILE("[PinManager] Module segment '{}' requires digital output type."), id);
    return false;
  }
  if (!isVirtualPin(virtualPin)) {
    WARNINGF(FMT_COMPILE("[PinManager] Module pin {:d} out of range ({:d}..{:d})."), virtualPin, VIRTUAL_PIN_MIN,
             VIRTUAL_PIN_MAX);
    return false;
  }
  if (!isValidHwModuleId(moduleId) || !isValidHwModuleChannel(channel)) {
    WARNINGF(FMT_COMPILE("[PinManager] Invalid module#{:d} ch={:d} for segment '{}'."), moduleId, channel, id);
    return false;
  }
  if (_registry.findById(id) >= 0) {
    WARNINGF(FMT_COMPILE("[PinManager] Module segment '{}' already exists."), id);
    return false;
  }
  if (_registry.getEntryByPin(virtualPin) != nullptr) {
    WARNINGF(FMT_COMPILE("[PinManager] Module pin {:d} already in use."), virtualPin);
    return false;
  }
  if (_registry.findModuleChannel(moduleId, channel) >= 0) {
    WARNINGF(FMT_COMPILE("[PinManager] Module#{:d} channel {:d} already bound to another segment."), moduleId, channel);
    return false;
  }

  const int slot = _registry.findEmptySlot();
  if (slot < 0) {
    WARNING("[PinManager] No empty slot for new module segment.");
    return false;
  }

  PinEntry* entry = _registry.getEntryByIndex(slot);
  if (!entry) return false;

  entry->hasGpio = false;
  entry->hasPwm = false;
  entry->hasAdc = false;
  entry->isVirtual = false;
  entry->isModuleChannel = true;
  entry->virtualState = false;
  entry->lastInputState = false;
  entry->nodeId = moduleId;
  entry->remotePin = channel;
  entry->virt = VirtualPinState{};

  _registry.setSegmentId(slot, id);
  entry->type = SegmentType::Output;
  entry->pinNumber = static_cast<int8_t>(virtualPin);
  entry->autoOffDelay = static_cast<uint16_t>(autoOffDelay < 0 ? 0 : autoOffDelay);
  _timerManager.clearEntryTimers(entry);
  entry->pendingRuleActionState = false;
  entry->pendingRuleActionAnalogValue = RULE_ANALOG_VALUE_UNSET;
  entry->isHandled = false;
  entry->clickCount = 0;
  entry->clickPolarity = false;
  entry->lastClickTimeMs = 0;
  entry->analogRangeActiveMask = 0;
  entry->setRule(rule);
  const unsigned long now = millis();
  entry->stateStartTime = now;
  entry->lastDebounceTime = now;
  entry->resetInputEvents();

  entry->active = true;
  _registry.mapPin(virtualPin, slot);

  INFOF(FMT_COMPILE("[PinManager] Added MODULE segment '{}' vpin={:d} -> mod#{:d} ch={:d}"), id, virtualPin, moduleId,
        channel);
  return true;
}

int PinManager::extractPinFromCanonicalId(const char* id) {
  if (UNLIKELY(id == nullptr || id[0] == '\0')) {
    return -1;
  }

  bool requireVirtual = false;
  bool requireLocal = false;
  const char* digits = nullptr;
  const uint8_t c0 = static_cast<uint8_t>(id[0]) | 0x20U;
  if (c0 == 'v' && (static_cast<uint8_t>(id[1]) | 0x20U) == 'p' && (static_cast<uint8_t>(id[2]) | 0x20U) == 'i' &&
      (static_cast<uint8_t>(id[3]) | 0x20U) == 'n' && id[4] == '_') {
    digits = id + 5;
    requireVirtual = true;
  } else if (c0 == 'g' && (static_cast<uint8_t>(id[1]) | 0x20U) == 'p' &&
             (static_cast<uint8_t>(id[2]) | 0x20U) == 'i' && (static_cast<uint8_t>(id[3]) | 0x20U) == 'o' &&
             id[4] == '_') {
    digits = id + 5;
    requireLocal = true;
  } else if (c0 == 'p' && (static_cast<uint8_t>(id[1]) | 0x20U) == 'i' &&
             (static_cast<uint8_t>(id[2]) | 0x20U) == 'n' && id[3] == '_') {
    digits = id + 4;
  } else if (id[0] >= '0' && id[0] <= '9') {
    digits = id;
  } else {
    return -1;
  }

  if (digits[0] < '0' || digits[0] > '9') {
    return -1;
  }

  int value = 0;
  int digitCount = 0;
  for (const char* p = digits; *p != '\0'; ++p) {
    if (*p < '0' || *p > '9') {
      return -1;
    }
    digitCount++;
    if (digitCount > 3) {
      return -1;
    }
    value = (value * 10) + (*p - '0');
  }

  if (requireVirtual) return isVirtualPin(value) ? value : -1;
  if (requireLocal) return isLocalGpioPin(value) ? value : -1;
  return isValidManagedPin(value) ? value : -1;
}

bool PinManager::removeSegmentByIndex(int idx) {
  PinEntry* entry = _registry.getEntryByIndex(idx);
  if (UNLIKELY(!entry || !entry->active)) return false;

  char removedId[32];
  strncpy(removedId, _registry.getSegmentId(idx), sizeof(removedId) - 1);
  removedId[sizeof(removedId) - 1] = '\0';
  const int removedPin = entry->pinNumber;
  const bool wasVirtual = entry->isVirtual;
  const bool wasModuleChannel = entry->isModuleChannel;
  const uint8_t removedNodeId = entry->nodeId;
  const uint8_t removedRemotePin = entry->remotePin;

  if (entry->hasGpio) {
    entry->gpio.turnOff();
    entry->hasGpio = false;
  }
  if (wasModuleChannel && _stateManager.getHwModuleManager() != nullptr) {
    _stateManager.getHwModuleManager()->writeChannel(removedNodeId, removedRemotePin, false);
  }
  if (entry->hasPwm) {
    entry->pwm.end();
    entry->hasPwm = false;
  }
  if (entry->hasAdc) {
    entry->adc.end();
    entry->hasAdc = false;
  }

  // Cancel all timers once and clean reverse LUT entries in PinTimerManager
  _timerManager.clearEntryTimers(entry);
  _registry.unmapPin(entry->pinNumber);

  entry->active = false;
  entry->isVirtual = false;
  entry->isModuleChannel = false;
  entry->virtualState = false;
  entry->pinNumber = -1;
  entry->nodeId = AUX_NODE_ID_LOCAL;
  entry->remotePin = REMOTE_PIN_UNSET;
  entry->type = SegmentType::Output;
  _registry.clearSegmentId(idx);
  entry->autoOffDelay = 0;
  entry->lastInputState = false;
  entry->pendingRuleActionState = false;
  entry->pendingRuleActionAnalogValue = RULE_ANALOG_VALUE_UNSET;
  entry->virt = VirtualPinState{};
  entry->virt.pwmResolution = DEFAULT_PWM_RESOLUTION;
  entry->virt.pwmFrequency = DEFAULT_PWM_FREQUENCY;
  entry->virt.adcResolution = DEFAULT_ADC_RESOLUTION;
  entry->virt.adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS;
  entry->virt.adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD;
  entry->isHandled = false;
  entry->clickCount = 0;
  entry->clickPolarity = false;
  entry->lastClickTimeMs = 0;
  entry->analogRangeActiveMask = 0;
  entry->clearRule();
  entry->stateStartTime = 0;
  entry->lastDebounceTime = 0;
  entry->clearInputState();

  INFOF(FMT_COMPILE("[PinManager] Removed {}segment '{}' (pin {:d})"),
        wasVirtual ? "virtual " : (wasModuleChannel ? "module " : ""), removedId, removedPin);
  if (!wasVirtual && !wasModuleChannel) {
    _stateManager.rebuildInputCache();
  }
  return true;
}

bool PinManager::removeSegment(const char* id) {
  const int idx = _registry.findById(id);
  if (idx < 0) {
    WARNINGF(FMT_COMPILE("[PinManager] Segment '{}' not found."), id ? id : "");
    return false;
  }
  return removeSegmentByIndex(idx);
}

bool PinManager::removeSegmentByPin(int pin) {
  const int idx = _registry.findIndexByPin(pin);
  if (idx < 0) {
    WARNINGF(FMT_COMPILE("[PinManager] No segment registered on pin {:d}."), pin);
    return false;
  }
  return removeSegmentByIndex(idx);
}

bool PinManager::removeSegmentByIdOrPin(const char* id, int fallbackPin) {
  if (id != nullptr && id[0] != '\0') {
    const int idx = _registry.findById(id);
    if (idx >= 0) {
      return removeSegmentByIndex(idx);
    }
  }

  if (isValidManagedPin(fallbackPin)) {
    const int pinIdx = _registry.findIndexByPin(fallbackPin);
    if (pinIdx >= 0) {
      const PinEntry* entry = _registry.getEntryByIndexConst(pinIdx);
      WARNINGF(FMT_COMPILE("[PinManager] Segment '{}' not found; resolved via fallback pin {:d} (stored id='{}')."),
               id ? id : "", fallbackPin, entry ? _registry.getSegmentId(pinIdx) : "");
      return removeSegmentByIndex(pinIdx);
    }
  }

  if (fallbackPin < 0 && id != nullptr && id[0] != '\0') {
    const int canonicalPin = extractPinFromCanonicalId(id);
    if (canonicalPin >= 0) {
      const int pinIdx = _registry.findIndexByPin(canonicalPin);
      if (pinIdx >= 0) {
        const PinEntry* entry = _registry.getEntryByIndexConst(pinIdx);
        WARNINGF(FMT_COMPILE("[PinManager] Canonical segment '{}' not found; resolved via pin {:d} (stored id='{}')."),
                 id, canonicalPin, entry ? _registry.getSegmentId(pinIdx) : "");
        return removeSegmentByIndex(pinIdx);
      }
    }
  }

  if (fallbackPin >= 0) {
    WARNINGF(FMT_COMPILE("[PinManager] Segment '{}' (fallback pin {:d}) not found."), id ? id : "", fallbackPin);
  } else {
    WARNINGF(FMT_COMPILE("[PinManager] Segment '{}' not found."), id ? id : "");
  }
  return false;
}

int PinManager::removeSegmentsByNodeId(uint8_t nodeId) {
  if (!isValidAuxNodeId(nodeId)) return 0;
  int removed = 0;
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (entry->active && entry->isVirtual && entry->nodeId == nodeId && removeSegmentByIndex(static_cast<int>(i))) {
      ++removed;
    }
  }
  if (removed > 0) {
    INFOF(FMT_COMPILE("[PinManager] Cascade-removed {:d} virtual segment(s) bound to aux node #{:d}"), removed, nodeId);
  }
  return removed;
}

int PinManager::removeSegmentsByModuleId(uint8_t moduleId) {
  if (!isValidHwModuleId(moduleId)) return 0;
  int removed = 0;
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (entry->active && entry->isModuleChannel && entry->nodeId == moduleId &&
        removeSegmentByIndex(static_cast<int>(i))) {
      ++removed;
    }
  }
  if (removed > 0) {
    INFOF(FMT_COMPILE("[PinManager] Cascade-removed {:d} module segment(s) bound to mod#{:d}"), removed, moduleId);
  }
  return removed;
}

void PinManager::clearAllSegments() {
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    removeSegmentByIndex(static_cast<int>(i));
  }
}

bool PinManager::updateSegmentRule(const char* id, const RuleConfig& rule) {
  const int idx = _registry.findById(id);
  if (idx < 0) return false;
  PinEntry* entry = _registry.getEntryByIndex(idx);
  if (!entry || (entry->type != SegmentType::Input && entry->type != SegmentType::AnalogInput)) return false;
  _timerManager.clearRuleTimersOnUpdate(entry);
  if (entry->inputState != nullptr) entry->inputState->cancelHoldRepeat();
  entry->clickCount = 0;
  entry->analogRangeActiveMask = 0;
  entry->setRule(rule);
  return true;
}

bool PinManager::updateSegmentRuleByPin(int pin, const RuleConfig& rule) {
  PinEntry* entry = _registry.getEntryByPin(pin);
  if (!entry || !entry->active || (entry->type != SegmentType::Input && entry->type != SegmentType::AnalogInput)) {
    return false;
  }
  _timerManager.clearRuleTimersOnUpdate(entry);
  if (entry->inputState != nullptr) entry->inputState->cancelHoldRepeat();
  entry->clickCount = 0;
  entry->analogRangeActiveMask = 0;
  entry->setRule(rule);
  return true;
}

bool PinManager::updateAnalogInputConfigByPin(int pin, uint16_t sampleIntervalMs, uint16_t deltaThreshold,
                                              uint16_t highThreshold, uint16_t lowThreshold, uint8_t resolution) {
  PinEntry* entry = _registry.getEntryByPin(pin);
  if (!entry || !entry->active || entry->type != SegmentType::AnalogInput) {
    return false;
  }

  if (entry->isVirtual) {
    if (resolution >= MIN_ADC_RESOLUTION && resolution <= MAX_ADC_RESOLUTION) {
      entry->virt.adcResolution = resolution;
    }
    const uint16_t maxAdcVal = static_cast<uint16_t>((1UL << entry->virt.adcResolution) - 1UL);
    entry->virt.adcSampleIntervalMs =
        uniuno::xtensa_asm::asm_clamp_u16(sampleIntervalMs, MIN_ADC_SAMPLE_INTERVAL_MS, MAX_ADC_SAMPLE_INTERVAL_MS);
    entry->virt.adcDeltaThreshold =
        uniuno::xtensa_asm::asm_clamp_u16(deltaThreshold, MIN_ADC_DELTA_THRESHOLD, maxAdcVal);
    entry->virt.adcHighThreshold = uniuno::xtensa_asm::asm_clamp_u16(highThreshold, 0U, maxAdcVal);
    entry->virt.adcLowThreshold =
        (entry->virt.adcHighThreshold == 0U)
            ? 0U
            : uniuno::xtensa_asm::asm_clamp_u16(lowThreshold, 0U, entry->virt.adcHighThreshold);
    INFOF(FMT_COMPILE(
              "[PinManager] Updated virtual analog_input pin={:d} ({:d}-bit sint={:d}ms delta={:d} ath={:d} atl={:d})"),
          pin, entry->virt.adcResolution, entry->virt.adcSampleIntervalMs, entry->virt.adcDeltaThreshold,
          entry->virt.adcHighThreshold, entry->virt.adcLowThreshold);
    return true;
  }

  if (!entry->hasAdc) {
    return false;
  }
  entry->adc.updateParameters(sampleIntervalMs, deltaThreshold, highThreshold, lowThreshold, resolution);
  entry->lastInputState = entry->adc.getThresholdState();
  _stateManager.rebuildInputCache();
  INFOF(FMT_COMPILE("[PinManager] Updated analog_input GPIO{:d} ({:d}-bit sint={:d}ms delta={:d} ath={:d} atl={:d})"),
        pin, entry->adc.getResolution(), entry->adc.getSampleIntervalMs(), entry->adc.getDeltaThreshold(),
        entry->adc.getHighThreshold(), entry->adc.getLowThreshold());
  return true;
}
