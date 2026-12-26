#include "ConditionEvaluator.h"
#include <Optimization/XtensaRuleAsm.h>

#if defined(ESP32) && defined(IRAM_ATTR)
#define COND_EVAL_IRAM IRAM_ATTR
#else
#define COND_EVAL_IRAM
#endif

namespace uniuno {
namespace rules {

HOT_PATH COND_EVAL_IRAM bool ConditionEvaluator::evaluateSingleWithTime(const RuleCondition& cond,
                                                                        const PinManager* pinManager,
                                                                        uint32_t& cachedNowMs, bool& hasNowMs) {
  if (UNLIKELY(pinManager == nullptr || !isValidManagedPin(cond.sourcePin))) {
    return false;
  }

  const uint8_t op = cond.op;
  // COND_STATE_HIGH: getPinState() already returns false for inactive/unregistered pins -> single lookup!
  if (op == COND_STATE_HIGH) {
    return pinManager->getPinState(cond.sourcePin);
  }

  // COND_STATE_LOW: must verify pin exists so unregistered pins never evaluate to true.
  if (op == COND_STATE_LOW) {
    return pinManager->hasPin(cond.sourcePin) && !pinManager->getPinState(cond.sourcePin);
  }

  // COND_INPUT_EVENT_WITHIN: hasInputEventWithin() already checks entry->active -> single lookup + lazy millis()!
  if (op == COND_INPUT_EVENT_WITHIN) {
    if (!hasNowMs) {
      cachedNowMs = static_cast<uint32_t>(millis());
      hasNowMs = true;
    }
    const bool expectedPolarity = (cond.value & 0x01U) != 0U;
    const int8_t holdTime = decodeRuleEventHoldTime(cond.value);
    return pinManager->hasInputEventWithin(cond.sourcePin, expectedPolarity, holdTime, cond.maxValue, cachedNowMs);
  }

  // Analog value ops: getPinAnalogValue() returns RULE_ANALOG_VALUE_UNSET (-1) if unregistered/inactive.
  const int16_t rawAnalog = pinManager->getPinAnalogValue(cond.sourcePin);
  if (UNLIKELY(rawAnalog < 0)) {
    return false;
  }

  const uint16_t current = static_cast<uint16_t>(rawAnalog);
  switch (op) {
  case COND_VAL_GT:
    return current > cond.value;
  case COND_VAL_GTE:
    return current >= cond.value;
  case COND_VAL_LT:
    return current < cond.value;
  case COND_VAL_LTE:
    return current <= cond.value;
  case COND_VAL_EQ:
    return current == cond.value;
  case COND_VAL_BETWEEN:
    return uniuno::xtensa_asm::asm_in_unordered_range_u16(current, cond.value, cond.maxValue);
  case COND_VAL_OUTSIDE:
    return !uniuno::xtensa_asm::asm_in_unordered_range_u16(current, cond.value, cond.maxValue);
  default:
    return false;
  }
}

HOT_PATH bool ConditionEvaluator::evaluateSingle(const RuleCondition& cond, const PinManager* pinManager) {
  uint32_t cachedNowMs = 0U;
  bool hasNowMs = false;
  return evaluateSingleWithTime(cond, pinManager, cachedNowMs, hasNowMs);
}

HOT_PATH bool ConditionEvaluator::evaluateAll(const RuleCondition* conditions, uint8_t count, uint8_t logic,
                                              const PinManager* pinManager) {
  if (LIKELY(count == 0U)) {
    return true;
  }

  if (UNLIKELY(conditions == nullptr || pinManager == nullptr)) {
    return false;
  }

  const uint8_t safeCount = (count <= MAX_RULE_CONDITIONS_PER_ACTION) ? count : MAX_RULE_CONDITIONS_PER_ACTION;
  uint32_t cachedNowMs = 0U;
  bool hasNowMs = false;

  if (logic == COND_LOGIC_OR) {
    UNROLL_LOOP(4)
    for (uint8_t i = 0; i < safeCount; ++i) {
      if (evaluateSingleWithTime(conditions[i], pinManager, cachedNowMs, hasNowMs)) {
        return true;
      }
    }
    return false;
  }

  UNROLL_LOOP(4)
  for (uint8_t i = 0; i < safeCount; ++i) {
    if (!evaluateSingleWithTime(conditions[i], pinManager, cachedNowMs, hasNowMs)) {
      return false;
    }
  }
  return true;
}

} // namespace rules
} // namespace uniuno
