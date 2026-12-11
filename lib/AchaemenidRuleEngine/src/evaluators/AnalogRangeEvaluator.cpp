#include "AnalogRangeEvaluator.h"
#include "../strategies/ActionStrategies.h"
#include "ConditionEvaluator.h"
#include <AppEvents.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Utilities/logging.h>

namespace uniuno {
namespace rules {

namespace {
void applyProportionalAction(uint16_t adcValue, const AnalogRangeRule& range,
                             const AnalogRangeProportionalAction& prop, RuleContext& ctx, bool& didApply) {
  if (ctx.pinManager == nullptr || !ctx.pinManager->isAnalogOutputPin(prop.targetPin)) {
    return;
  }
  const uint8_t targetRes = ctx.pinManager->getPinPwmResolution(prop.targetPin);
  if (targetRes == 0 || targetRes > MAX_PWM_RESOLUTION) {
    return;
  }
  const uint16_t targetMaxDuty = static_cast<uint16_t>((1UL << targetRes) - 1UL);
  if (targetMaxDuty == 0) {
    return;
  }

  const uint16_t outMinDuty =
      (prop.unit == RULE_ANALOG_STEP_RAW)
          ? (prop.outMin > targetMaxDuty ? targetMaxDuty : prop.outMin)
          : static_cast<uint16_t>(((prop.outMin > 100 ? 100UL : prop.outMin) * targetMaxDuty + 50UL) / 100UL);
  const uint16_t outMaxDuty =
      (prop.unit == RULE_ANALOG_STEP_RAW)
          ? (prop.outMax > targetMaxDuty ? targetMaxDuty : prop.outMax)
          : static_cast<uint16_t>(((prop.outMax > 100 ? 100UL : prop.outMax) * targetMaxDuty + 50UL) / 100UL);

  uint16_t targetDuty = outMaxDuty;
  if (range.maxValue > range.minValue) {
    const uint16_t clampedIn =
        (adcValue <= range.minValue) ? range.minValue : ((adcValue >= range.maxValue) ? range.maxValue : adcValue);
    const int32_t inSpan = static_cast<int32_t>(range.maxValue - range.minValue);
    const int32_t inPos = static_cast<int32_t>(clampedIn - range.minValue);
    const int32_t outSpan = static_cast<int32_t>(outMaxDuty) - static_cast<int32_t>(outMinDuty);
    const int32_t halfRound = (outSpan >= 0) ? (inSpan / 2) : -(inSpan / 2);
    const int32_t mapped = static_cast<int32_t>(outMinDuty) +
                           static_cast<int32_t>((static_cast<int64_t>(inPos) * outSpan + halfRound) / inSpan);
    targetDuty = mapped <= 0 ? 0 : (mapped >= targetMaxDuty ? targetMaxDuty : static_cast<uint16_t>(mapped));
  }

  const int16_t curAnalog = ctx.pinManager->getPinAnalogValue(prop.targetPin);
  const bool curState = ctx.pinManager->getPinState(prop.targetPin);
  const bool nextState = targetDuty > 0;
  if (curAnalog != static_cast<int16_t>(targetDuty) || curState != nextState) {
    ActionExecutor::applyProportionalAnalog(prop.targetPin, targetDuty, ctx);
    didApply = true;
  }
}
} // namespace

AnalogRangeEvaluator::AnalogRangeEvaluator(RuleContext& ctx) : _ctx(ctx) {}

HOT_PATH uint8_t AnalogRangeEvaluator::evaluate(int sourcePin, uint16_t value, uint8_t resolution,
                                                const RuleConfig& rule) {
  if (UNLIKELY(!rule.active || rule.analogRangeCount == 0 || _ctx.pinManager == nullptr)) {
    return 0;
  }

  const uint8_t safeRes =
      (resolution >= MIN_ADC_RESOLUTION && resolution <= MAX_ADC_RESOLUTION) ? resolution : DEFAULT_ADC_RESOLUTION;
  const uint16_t maxScale = static_cast<uint16_t>((1UL << safeRes) - 1UL);
  const uint8_t count =
      (rule.analogRangeCount <= MAX_ANALOG_RANGE_RULES) ? rule.analogRangeCount : MAX_ANALOG_RANGE_RULES;

  const uint8_t prevMask = _ctx.pinManager->getAnalogRangeMaskByPin(sourcePin);
  uint8_t nextMask = 0;
  uint8_t propMask = 0;
  uint8_t triggered = 0;

  // First pass: compute the full range mask before evaluating any actions.
  for (uint8_t i = 0; i < count; ++i) {
    const AnalogRangeRule& range = rule.analogRanges[i];
    if (UNLIKELY(!range.enabled)) {
      continue;
    }

    const bool wasIn = ((prevMask >> i) & 1U) != 0U;
    const bool nowIn =
        uniuno::xtensa_asm::asm_range_eval(value, range.minValue, range.maxValue, range.hysteresis, maxScale, wasIn);
    if (nowIn) {
      nextMask |= static_cast<uint8_t>(1U << i);
      if (range.proportionalActionCount > 0) {
        propMask |= static_cast<uint8_t>(1U << i);
      }
    }
  }

  // Persist the new mask before dispatching actions to preserve cascade consistency.
  _ctx.pinManager->setAnalogRangeMaskByPin(sourcePin, nextMask);
  const uint8_t diffMask = static_cast<uint8_t>(prevMask ^ nextMask);
  if (LIKELY(diffMask == 0 && propMask == 0)) {
    return 0;
  }

  // Evaluate range-level guard conditions against one pre-action snapshot.
  const uint8_t evalMask = static_cast<uint8_t>(diffMask | propMask);
  uint8_t fireMask = 0;
  for (uint8_t i = 0; i < count; ++i) {
    if (((evalMask >> i) & 1U) == 0U) {
      continue;
    }
    const AnalogRangeRule& range = rule.analogRanges[i];
    if (UNLIKELY(!range.enabled)) {
      continue;
    }

    const bool entered = ((nextMask >> i) & 1U) != 0U;
    const bool localConditionsPassed =
        ConditionEvaluator::evaluateAll(range.conditions, range.conditionCount, range.conditionLogic, _ctx.pinManager);
    if (localConditionsPassed) {
      fireMask |= static_cast<uint8_t>(1U << i);
    }

    if (((diffMask >> i) & 1U) == 0U) {
      continue;
    }

    const uint8_t rangeBit = static_cast<uint8_t>(1U << i);
    const bool workerEnterEdge = (rule.workerRangeEnterMask & rangeBit) != 0U;
    const bool workerExitEdge = (rule.workerRangeExitMask & rangeBit) != 0U;
    const bool workerEdge = entered ? workerEnterEdge : workerExitEdge;
    const bool workerOwnsGuard = (rule.workerRangeGuardMask & rangeBit) != 0U;
    // AND guards are already conclusively false when a local condition fails.
    // OR guards still need Worker evaluation because a remote time condition may pass.
    const bool workerMayStillPass = workerOwnsGuard && range.conditionLogic == COND_LOGIC_OR;
    if (workerEdge && (localConditionsPassed || workerMayStillPass) && _ctx.eventBus != nullptr) {
      const bool sourceState = _ctx.pinManager->getPinState(sourcePin);
      const int16_t rawValue = static_cast<int16_t>(value);
      CloudRuleEventRequestEvent workerEvent(sourcePin, sourceState, rawValue, safeRes);
      workerEvent.isAnalogRange = true;
      workerEvent.rangeId = i;
      workerEvent.entering = entered;
      workerEvent.hasLocalConditions = range.conditionCount > 0;
      workerEvent.conditionsPassed = localConditionsPassed;
      _ctx.eventBus->dispatch(workerEvent);
    }
  }

  // Execute each edge's ordered action batch and proportional mappings after guards are evaluated.
  for (uint8_t i = 0; i < count; ++i) {
    if (((fireMask >> i) & 1U) == 0U) {
      continue;
    }
    const AnalogRangeRule& range = rule.analogRanges[i];
    bool rangeDidAct = false;

    if (((diffMask >> i) & 1U) != 0U) {
      const bool entered = ((nextMask >> i) & 1U) != 0U;
      const AnalogRangeAction* actions = entered ? range.onEnterActions : range.onExitActions;
      const uint8_t rawCount = entered ? range.enterActionCount : range.exitActionCount;
      const uint8_t actionCount =
          rawCount <= MAX_ANALOG_RANGE_ACTIONS_PER_EDGE ? rawCount : MAX_ANALOG_RANGE_ACTIONS_PER_EDGE;

      INFOF("[AnalogRule] GPIO%d val=%u %s range[%u] [%u..%u] (hyst=%u) actions=%u", sourcePin,
            static_cast<unsigned int>(value), entered ? "ENTERED" : "EXITED", static_cast<unsigned int>(i),
            static_cast<unsigned int>(range.minValue), static_cast<unsigned int>(range.maxValue),
            static_cast<unsigned int>(range.hysteresis), static_cast<unsigned int>(actionCount));

      for (uint8_t actionIndex = 0; actionIndex < actionCount; ++actionIndex) {
        ActionExecutor::executeUnchecked(actions[actionIndex].toRuleAction(), sourcePin, _ctx);
      }
      if (actionCount > 0) {
        rangeDidAct = true;
      }
    }

    if (((propMask >> i) & 1U) != 0U) {
      const uint8_t propCount = (range.proportionalActionCount <= MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS)
                                    ? range.proportionalActionCount
                                    : MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS;
      for (uint8_t propIndex = 0; propIndex < propCount; ++propIndex) {
        applyProportionalAction(value, range, range.proportionalActions[propIndex], _ctx, rangeDidAct);
      }
    }

    if (rangeDidAct) {
      ++triggered;
    }
  }

  return triggered;
}

} // namespace rules
} // namespace uniuno
