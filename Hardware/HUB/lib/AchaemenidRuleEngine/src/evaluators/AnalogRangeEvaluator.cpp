#include "AnalogRangeEvaluator.h"
#include "../strategies/ActionStrategies.h"
#include "ConditionEvaluator.h"
#include <AppEvents.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaRuleAsm.h>
#include <Utilities/logging.h>

namespace uniuno {
namespace rules {

namespace {

HOT_PATH void applyProportionalActionFast(uint16_t adcValue, const uniuno::xtensa_asm::RangeBoundsHot& bounds,
                                          const uniuno::xtensa_asm::FastDivU32& invInSpan,
                                          const AnalogRangeProportionalAction& prop, CompiledProportionalTarget& cached,
                                          RuleContext& ctx, bool& didApply) {
  if (UNLIKELY(ctx.pinManager == nullptr || !ctx.pinManager->isAnalogOutputPin(prop.targetPin))) {
    return;
  }

  const uint8_t targetRes = ctx.pinManager->getPinPwmResolution(prop.targetPin);
  if (UNLIKELY(targetRes == 0U || targetRes > MAX_PWM_RESOLUTION)) {
    return;
  }

  // Refresh cached duty endpoints only on first use or if target PWM resolution was reconfigured.
  if (UNLIKELY(cached.valid == 0U || cached.cachedTargetRes != targetRes)) {
    CompiledProportionalTarget::compute(prop, targetRes, cached);
    if (UNLIKELY(cached.valid == 0U)) {
      return;
    }
  }

  const uint16_t targetDuty = uniuno::xtensa_asm::asm_proportional_map_u16(
      adcValue, bounds.minVal, bounds.maxVal, cached.outMinDuty, cached.outMaxDuty, cached.targetMaxDuty, invInSpan);

  const int16_t curAnalog = ctx.pinManager->getPinAnalogValue(prop.targetPin);
  const bool curState = ctx.pinManager->getPinState(prop.targetPin);
  const bool nextState = targetDuty > 0U;
  if (curAnalog != static_cast<int16_t>(targetDuty) || curState != nextState) {
    ActionExecutor::applyProportionalAnalog(prop.targetPin, targetDuty, ctx);
    didApply = true;
  }
}

} // namespace

AnalogRangeEvaluator::AnalogRangeEvaluator(RuleContext& ctx, CompiledRuleCache* cache) : _ctx(ctx), _cache(cache) {}

HOT_PATH uint8_t AnalogRangeEvaluator::evaluate(int sourcePin, uint16_t value, uint8_t resolution,
                                                const RuleConfig& rule) {
  if (UNLIKELY(!rule.active || rule.analogRangeCount == 0U || _ctx.pinManager == nullptr)) {
    return 0U;
  }

  const uint8_t safeRes =
      (resolution >= MIN_ADC_RESOLUTION && resolution <= MAX_ADC_RESOLUTION) ? resolution : DEFAULT_ADC_RESOLUTION;

  // O(1) PSRAM compiled plan lookup for PinManager-owned rules; stack fallback for ad-hoc rules.
  CompiledAnalogPlan stackPlan;
  CompiledAnalogPlan* plan =
      (_cache != nullptr) ? _cache->acquireAnalogPlan(sourcePin, safeRes, rule, _ctx.pinManager) : nullptr;
  if (UNLIKELY(plan == nullptr)) {
    CompiledAnalogPlan::compile(rule, safeRes, _ctx.pinManager, stackPlan);
    plan = &stackPlan;
  }

  const uint8_t prevMask = _ctx.pinManager->getAnalogRangeMaskByPin(sourcePin);

  // Pass 1: Evaluate all ranges in one zero-overhead-loop Xtensa batch over 48 contiguous bytes.
  const uint8_t nextMask =
      uniuno::xtensa_asm::asm_eval_range_batch(value, plan->bounds, plan->count, plan->enabledMask, prevMask);

  const uint8_t diffMask = static_cast<uint8_t>(prevMask ^ nextMask);
  const uint8_t activePropMask = static_cast<uint8_t>(nextMask & plan->propMask);

  // Persist the new mask before dispatching actions only when a range edge actually occurred.
  if (UNLIKELY(diffMask != 0U)) {
    _ctx.pinManager->setAnalogRangeMaskByPin(sourcePin, nextMask);
  }

  if (LIKELY(diffMask == 0U && activePropMask == 0U)) {
    return 0U;
  }

  // Pass 2: Evaluate range-level guard conditions against one pre-action snapshot (O(popcount)).
  uint16_t evalMask = static_cast<uint16_t>(diffMask | activePropMask);
  uint16_t fireMask = 0U;
  while (evalMask != 0U) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb16(evalMask);
    const uint8_t rangeBit = static_cast<uint8_t>(1U << i);
    const AnalogRangeRule& range = rule.analogRanges[i];

    const bool localConditionsPassed =
        ConditionEvaluator::evaluateAll(range.conditions, range.conditionCount, range.conditionLogic, _ctx.pinManager);
    if (localConditionsPassed) {
      fireMask |= rangeBit;
    }

    if ((diffMask & rangeBit) == 0U) {
      continue;
    }

    const bool entered = (nextMask & rangeBit) != 0U;
    const bool workerEdge =
        entered ? ((rule.workerRangeEnterMask & rangeBit) != 0U) : ((rule.workerRangeExitMask & rangeBit) != 0U);
    if (UNLIKELY(workerEdge && _ctx.eventBus != nullptr)) {
      const bool workerOwnsGuard = (rule.workerRangeGuardMask & rangeBit) != 0U;
      // AND guards are already conclusively false when a local condition fails.
      // OR guards still need Worker evaluation because a remote time condition may pass.
      const bool workerMayStillPass = workerOwnsGuard && range.conditionLogic == COND_LOGIC_OR;
      if (localConditionsPassed || workerMayStillPass) {
        const bool sourceState = _ctx.pinManager->getPinState(sourcePin);
        const int16_t rawValue = static_cast<int16_t>(value);
        CloudRuleEventRequestEvent workerEvent(sourcePin, sourceState, rawValue, safeRes);
        workerEvent.isAnalogRange = true;
        workerEvent.rangeId = i;
        workerEvent.entering = entered;
        workerEvent.hasLocalConditions = range.conditionCount > 0U;
        workerEvent.conditionsPassed = localConditionsPassed;
        _ctx.eventBus->dispatch(workerEvent);
      }
    }
  }

  // Pass 3: Execute each passing range's edge action batch and proportional mappings (O(popcount)).
  uint8_t triggered = 0U;
  while (fireMask != 0U) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb16(fireMask);
    const uint8_t rangeBit = static_cast<uint8_t>(1U << i);
    const AnalogRangeRule& range = rule.analogRanges[i];
    bool rangeDidAct = false;

    if ((diffMask & rangeBit) != 0U) {
      const bool entered = (nextMask & rangeBit) != 0U;
      const AnalogRangeAction* actions = entered ? range.onEnterActions : range.onExitActions;
      const uint8_t rawCount = entered ? range.enterActionCount : range.exitActionCount;
      const uint8_t actionCount =
          rawCount <= MAX_ANALOG_RANGE_ACTIONS_PER_EDGE ? rawCount : MAX_ANALOG_RANGE_ACTIONS_PER_EDGE;

      INFOF(FMT_COMPILE("[AnalogRule] GPIO{:d} val={:d} {} range[{:d}] [{:d}..{:d}] (hyst={:d}) actions={:d}"),
            sourcePin, static_cast<unsigned int>(value), entered ? "ENTERED" : "EXITED", static_cast<unsigned int>(i),
            static_cast<unsigned int>(range.minValue), static_cast<unsigned int>(range.maxValue),
            static_cast<unsigned int>(range.hysteresis), static_cast<unsigned int>(actionCount));

      // Direct AnalogRangeAction dispatch avoids constructing a 44-byte RuleAction copy per action.
      for (uint8_t actionIndex = 0; actionIndex < actionCount; ++actionIndex) {
        ActionExecutor::executeUnchecked(actions[actionIndex], sourcePin, _ctx);
      }
      if (actionCount > 0U) {
        rangeDidAct = true;
      }
    }

    if ((activePropMask & rangeBit) != 0U) {
      const uint8_t propCount = (range.proportionalActionCount <= MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS)
                                    ? range.proportionalActionCount
                                    : MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS;
      for (uint8_t propIndex = 0; propIndex < propCount; ++propIndex) {
        applyProportionalActionFast(value, plan->bounds[i], plan->invInSpan[i], range.proportionalActions[propIndex],
                                    plan->propTargets[i][propIndex], _ctx, rangeDidAct);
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
