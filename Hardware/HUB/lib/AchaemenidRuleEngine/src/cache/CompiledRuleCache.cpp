#include "CompiledRuleCache.h"
#include <Optimization/XtensaAnalogAsm.h>
#include <new>

namespace uniuno {
namespace rules {

HOT_PATH void CompiledDigitalSidePlan::compile(const RuleAction* actions, int count, CompiledDigitalSidePlan& out) {
  out.reset();
  if (UNLIKELY(actions == nullptr || count <= 0)) {
    return;
  }

  const uint8_t safeCount = (count <= MAX_RULE_ACTIONS_PER_SIDE) ? static_cast<uint8_t>(count)
                                                                 : static_cast<uint8_t>(MAX_RULE_ACTIONS_PER_SIDE);
  out.safeCount = safeCount;

  uint16_t workerMask = 0U;
  uint16_t doubleClickMask = 0U;
  uint16_t immUncond = 0U;
  uint16_t immCond = 0U;
  uint16_t h3Uncond = 0U;
  uint16_t h3Cond = 0U;
  uint16_t h5Uncond = 0U;
  uint16_t h5Cond = 0U;
  uint16_t h10Uncond = 0U;
  uint16_t h10Cond = 0U;
  uint16_t repeatMask = 0U;
  int16_t maxPosHold = 0;
  int8_t maxPosIdx = -1;

  for (uint8_t i = 0; i < safeCount; ++i) {
    const uint16_t bit = static_cast<uint16_t>(1U << i);
    const RuleAction& act = actions[i];
    if (act.workerOnly) {
      workerMask |= bit;
      continue;
    }

    const int16_t h = act.requiredHoldTime;
    const bool hasCond = act.conditionCount > 0U;
    if (h == 0) {
      if (hasCond) {
        immCond |= bit;
      } else {
        immUncond |= bit;
      }
    } else if (h > 0) {
      if (h > maxPosHold) {
        maxPosHold = h;
        maxPosIdx = static_cast<int8_t>(i);
      }
      if (h == 3) {
        if (hasCond) {
          h3Cond |= bit;
        } else {
          h3Uncond |= bit;
        }
      } else if (h == 5) {
        if (hasCond) {
          h5Cond |= bit;
        } else {
          h5Uncond |= bit;
        }
      } else if (h == 10) {
        if (hasCond) {
          h10Cond |= bit;
        } else {
          h10Uncond |= bit;
        }
      }
    } else if (h == RULE_TRIGGER_DOUBLE_CLICK) {
      doubleClickMask |= bit;
    } else if (isHoldRepeatTrigger(h)) {
      repeatMask |= bit;
    }
  }

  out.workerMask = workerMask;
  out.doubleClickMask = doubleClickMask;
  out.immediateUncondMask = immUncond;
  out.immediateCondMask = immCond;
  out.hold3UncondMask = h3Uncond;
  out.hold3CondMask = h3Cond;
  out.hold5UncondMask = h5Uncond;
  out.hold5CondMask = h5Cond;
  out.hold10UncondMask = h10Uncond;
  out.hold10CondMask = h10Cond;
  out.holdRepeatMask = repeatMask;
  out.maxPositiveHold = maxPosHold;
  out.maxPositiveIdx = maxPosIdx;
}

HOT_PATH void CompiledProportionalTarget::compute(const AnalogRangeProportionalAction& prop, uint8_t targetRes,
                                                  CompiledProportionalTarget& out) {
  if (UNLIKELY(targetRes == 0U || targetRes > MAX_PWM_RESOLUTION)) {
    out.reset();
    return;
  }

  const uint16_t targetMaxDuty = static_cast<uint16_t>((1UL << targetRes) - 1UL);
  if (UNLIKELY(targetMaxDuty == 0U)) {
    out.reset();
    return;
  }

  uint16_t outMinDuty;
  uint16_t outMaxDuty;
  if (prop.unit == RULE_ANALOG_STEP_RAW) {
    outMinDuty = (prop.outMin > targetMaxDuty) ? targetMaxDuty : prop.outMin;
    outMaxDuty = (prop.outMax > targetMaxDuty) ? targetMaxDuty : prop.outMax;
  } else {
    const uint32_t clampedMinPct = (prop.outMin > 100U) ? 100UL : static_cast<uint32_t>(prop.outMin);
    const uint32_t clampedMaxPct = (prop.outMax > 100U) ? 100UL : static_cast<uint32_t>(prop.outMax);
    outMinDuty = static_cast<uint16_t>(uniuno::xtensa_asm::asm_div100_u32(clampedMinPct * targetMaxDuty + 50UL));
    outMaxDuty = static_cast<uint16_t>(uniuno::xtensa_asm::asm_div100_u32(clampedMaxPct * targetMaxDuty + 50UL));
  }

  out.outMinDuty = outMinDuty;
  out.outMaxDuty = outMaxDuty;
  out.targetMaxDuty = targetMaxDuty;
  out.cachedTargetRes = targetRes;
  out.valid = 1U;
}

HOT_PATH void CompiledAnalogPlan::compile(const RuleConfig& rule, uint8_t safeRes, const PinManager* pinManager,
                                          CompiledAnalogPlan& out) {
  out.reset();
  const uint8_t count =
      (rule.analogRangeCount <= MAX_ANALOG_RANGE_RULES) ? rule.analogRangeCount : MAX_ANALOG_RANGE_RULES;
  const uint16_t maxScale = static_cast<uint16_t>((1UL << safeRes) - 1UL);

  out.count = count;
  out.resolution = safeRes;

  uint8_t enabledMask = 0U;
  uint8_t propMask = 0U;

  for (uint8_t i = 0; i < count; ++i) {
    const AnalogRangeRule& range = rule.analogRanges[i];
    const uint8_t bit = static_cast<uint8_t>(1U << i);

    const uint16_t minV = range.minValue;
    const uint16_t maxV = range.maxValue;
    const uint16_t hyst = range.hysteresis;
    const uint16_t exitMin = (minV > hyst) ? static_cast<uint16_t>(minV - hyst) : 0U;
    const uint32_t rawExitMax = static_cast<uint32_t>(maxV) + static_cast<uint32_t>(hyst);
    const uint16_t exitMax = (rawExitMax > maxScale) ? maxScale : static_cast<uint16_t>(rawExitMax);

    out.bounds[i].minVal = minV;
    out.bounds[i].maxVal = maxV;
    out.bounds[i].exitMin = exitMin;
    out.bounds[i].exitMax = exitMax;

    const uint16_t inSpan = (maxV > minV) ? static_cast<uint16_t>(maxV - minV) : 0U;
    out.invInSpan[i] = uniuno::xtensa_asm::make_fast_div_u32(inSpan);

    if (range.enabled) {
      enabledMask |= bit;
      if (range.proportionalActionCount > 0U) {
        propMask |= bit;
      }
    }

    const uint8_t propCount = (range.proportionalActionCount <= MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS)
                                  ? range.proportionalActionCount
                                  : MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS;
    for (uint8_t p = 0; p < propCount; ++p) {
      const AnalogRangeProportionalAction& prop = range.proportionalActions[p];
      if (pinManager != nullptr && pinManager->isAnalogOutputPin(prop.targetPin)) {
        const uint8_t targetRes = pinManager->getPinPwmResolution(prop.targetPin);
        CompiledProportionalTarget::compute(prop, targetRes, out.propTargets[i][p]);
      } else {
        out.propTargets[i][p].reset();
      }
    }
  }

  out.enabledMask = enabledMask;
  out.propMask = propMask;
}

CompiledRuleCache::~CompiledRuleCache() {
  if (rawStorage_ != nullptr) {
    uniuno::psramFree(rawStorage_);
    rawStorage_ = nullptr;
    slots_ = nullptr;
  }
}

bool CompiledRuleCache::ensureAllocated() {
  if (LIKELY(slots_ != nullptr)) {
    return true;
  }
  const size_t totalBytes = sizeof(CompiledPinRuleSlot) * kSlotCount + 31U;
  void* raw = uniuno::psramPreferMalloc(totalBytes);
  if (UNLIKELY(raw == nullptr)) {
    return false;
  }
  rawStorage_ = raw;
  const uintptr_t alignedAddr = (reinterpret_cast<uintptr_t>(raw) + 31U) & ~static_cast<uintptr_t>(31U);
  slots_ = reinterpret_cast<CompiledPinRuleSlot*>(alignedAddr);
  for (uint16_t i = 0; i < kSlotCount; ++i) {
    slots_[i].reset();
  }
  return true;
}

HOT_PATH CompiledPinRuleSlot* CompiledRuleCache::acquireDigitalSlot(int sourcePin, const RuleConfig& rule,
                                                                    const PinManager* pinManager) {
  if (UNLIKELY(pinManager == nullptr || !isValidManagedPin(sourcePin))) {
    return nullptr;
  }
  // Only cache rules owned by PinManager so ad-hoc stack RuleConfig mutations remain 100% coherent.
  if (UNLIKELY(&rule != pinManager->getRuleByPinPtr(sourcePin))) {
    return nullptr;
  }
  if (UNLIKELY(!ensureAllocated())) {
    return nullptr;
  }

  const uint16_t liveVersion = pinManager->getRuleVersionByPin(sourcePin);
  CompiledPinRuleSlot& slot = slots_[slotIndexForPin(sourcePin)];
  const uint8_t pinByte = static_cast<uint8_t>(sourcePin);

  if (UNLIKELY(slot.pinTag != pinByte || slot.rulePtr != &rule || slot.ruleVersion != liveVersion)) {
    slot.rulePtr = &rule;
    slot.ruleVersion = liveVersion;
    slot.pinTag = pinByte;
    slot.flags = 0U;
  }

  if (UNLIKELY((slot.flags & CompiledPinRuleSlot::FLAG_DIGITAL_VALID) == 0U)) {
    CompiledDigitalSidePlan::compile(rule.lowActions, rule.lowActionCount, slot.digitalSides[0]);
    CompiledDigitalSidePlan::compile(rule.highActions, rule.highActionCount, slot.digitalSides[1]);
    slot.flags |= CompiledPinRuleSlot::FLAG_DIGITAL_VALID;
  }
  return &slot;
}

HOT_PATH CompiledAnalogPlan* CompiledRuleCache::acquireAnalogPlan(int sourcePin, uint8_t safeRes,
                                                                  const RuleConfig& rule,
                                                                  const PinManager* pinManager) {
  if (UNLIKELY(pinManager == nullptr || !isValidManagedPin(sourcePin))) {
    return nullptr;
  }
  if (UNLIKELY(&rule != pinManager->getRuleByPinPtr(sourcePin))) {
    return nullptr;
  }
  if (UNLIKELY(!ensureAllocated())) {
    return nullptr;
  }

  const uint16_t liveVersion = pinManager->getRuleVersionByPin(sourcePin);
  CompiledPinRuleSlot& slot = slots_[slotIndexForPin(sourcePin)];
  const uint8_t pinByte = static_cast<uint8_t>(sourcePin);

  if (UNLIKELY(slot.pinTag != pinByte || slot.rulePtr != &rule || slot.ruleVersion != liveVersion)) {
    slot.rulePtr = &rule;
    slot.ruleVersion = liveVersion;
    slot.pinTag = pinByte;
    slot.flags = 0U;
  }

  if (UNLIKELY((slot.flags & CompiledPinRuleSlot::FLAG_ANALOG_VALID) == 0U || slot.analog.resolution != safeRes)) {
    CompiledAnalogPlan::compile(rule, safeRes, pinManager, slot.analog);
    slot.flags |= CompiledPinRuleSlot::FLAG_ANALOG_VALID;
  }
  return &slot.analog;
}

void CompiledRuleCache::invalidatePin(int pin) {
  if (slots_ == nullptr || !isValidManagedPin(pin)) {
    return;
  }
  CompiledPinRuleSlot& slot = slots_[slotIndexForPin(pin)];
  if (slot.pinTag == static_cast<uint8_t>(pin)) {
    slot.reset();
  }
}

void CompiledRuleCache::invalidateAll() {
  if (slots_ == nullptr) {
    return;
  }
  for (uint16_t i = 0; i < kSlotCount; ++i) {
    slots_[i].reset();
  }
}

} // namespace rules
} // namespace uniuno
