#include "ActionStrategies.h"
#include "../evaluators/ConditionEvaluator.h"
#include <Utilities/logging.h>
#include <AppEvents.h>
#include <Optimization/CompilerTraits.h>

namespace uniuno {
namespace rules {

/**
 * @brief Helper to update physical pin state (digital or analog PWM) and dispatch state change event.
 */
HOT_PATH static void applyState(int targetPin, bool stateToApply, int16_t analogValue, RuleContext& ctx) {
  if (ctx.pinManager == nullptr) return;

  // An independent automation transition supersedes any Dashboard auto-off timer.
  uniuno::TimerHandle autoOff = ctx.pinManager->getTimerIdByPin(targetPin);
  if (autoOff.isActive()) autoOff.cancel();
  ctx.pinManager->setTimerIdByPin(targetPin, uniuno::TimerHandle());

  bool applied = false;
  if (analogValue >= 0) {
    if (!ctx.pinManager->isAnalogOutputPin(targetPin)) {
      WARNINGF("[Rule] Rejected PWM action: GPIO %d is not an analog output segment", targetPin);
      return;
    }
    applied = ctx.pinManager->setPinAnalogValue(targetPin, static_cast<uint16_t>(analogValue));
  } else {
    applied = ctx.pinManager->setPinState(targetPin, stateToApply);
  }

  if (applied) {
    if (ctx.eventBus != nullptr) {
      const bool actualState = ctx.pinManager->getPinState(targetPin);
      const int16_t actualAnalog = ctx.pinManager->getPinAnalogValue(targetPin);
      const uint8_t actualRes = ctx.pinManager->getPinPwmResolution(targetPin);
      PinStateChangedEvent changed{targetPin,    actualState, true, PinStateChangeOrigin::Automation,
                                   actualAnalog, actualRes};
      ctx.eventBus->dispatch(changed);
    }
  } else {
    WARNINGF("[Rule] Action failed: target GPIO %d is not registered as an output segment", targetPin);
  }
}

/**
 * @brief Shared helper to schedule a deferred rule action timer (used by AFTER_DELAY and FOR_DURATION).
 *        Eliminates duplicate lambda instantiations in Flash while keeping hot-path code compact.
 */
static void scheduleDeferredRuleAction(RuleContext& ctx, int targetPin, bool stateToApply, int16_t analogValue,
                                       int actDelay) {
  ctx.pinManager->setPendingRuleActionState(targetPin, stateToApply);
  ctx.pinManager->setPendingRuleActionAnalogValue(targetPin, analogValue);
  uniuno::TimerHandle newTimer = ctx.appTimer->setTimeout(
      [ctx, targetPin, stateToApply, analogValue]() mutable {
        if (ctx.pinManager != nullptr) {
          ctx.pinManager->setRuleActionTimerIdByPin(targetPin, uniuno::TimerHandle());
          ctx.pinManager->setPendingRuleActionAnalogValue(targetPin, RULE_ANALOG_VALUE_UNSET);
        }
        applyState(targetPin, stateToApply, analogValue, ctx);
      },
      actDelay * 1000);
  ctx.pinManager->setRuleActionTimerIdByPin(targetPin, newTimer);
}

/**
 * @brief Execute a RuleAction with direct dispatch (no vtable overhead).
 *
 * @param act The rule action definition containing target pin, state/value, delay, and action type.
 * @param sourcePin The pin that triggered the action.
 * @param ctx System context providing timers, event bus, and pin manager.
 */
HOT_PATH void ActionExecutor::execute(const RuleAction& act, int sourcePin, RuleContext& ctx) {
  if (UNLIKELY(act.targetPin < 0 || ctx.pinManager == nullptr)) return;
  if (!ConditionEvaluator::evaluateAll(act.conditions, act.conditionCount, act.conditionLogic, ctx.pinManager)) {
    return;
  }
  executeUnchecked(act, sourcePin, ctx);
}

HOT_PATH bool ActionExecutor::executeMatchingHold(const RuleAction* actions, int count, int matchHoldTime,
                                                  int sourcePin, RuleContext& ctx) {
  if (UNLIKELY(actions == nullptr || count <= 0 || ctx.pinManager == nullptr)) return false;

  const int safeCount = (count <= MAX_RULE_ACTIONS_PER_SIDE) ? count : MAX_RULE_ACTIONS_PER_SIDE;
  uint16_t passMask = 0;

  // Phase 1: Evaluate all matching actions against the pre-execution pin snapshot
  // so earlier actions in the batch cannot alter conditions seen by sibling actions.
  for (int i = 0; i < safeCount; ++i) {
    if (actions[i].requiredHoldTime == matchHoldTime &&
        ConditionEvaluator::evaluateAll(actions[i].conditions, actions[i].conditionCount, actions[i].conditionLogic,
                                        ctx.pinManager)) {
      passMask |= static_cast<uint16_t>(1U << i);
    }
  }

  if (passMask == 0) return false;

  // Phase 2: Dispatch all actions whose guard conditions passed
  for (int i = 0; i < safeCount; ++i) {
    if ((passMask & static_cast<uint16_t>(1U << i)) != 0U) {
      executeUnchecked(actions[i], sourcePin, ctx);
    }
  }

  return true;
}

HOT_PATH void ActionExecutor::executeUnchecked(const RuleAction& act, int sourcePin, RuleContext& ctx) {
  (void)sourcePin;
  if (UNLIKELY(act.targetPin < 0 || ctx.pinManager == nullptr)) return;

  const int tPin = act.targetPin;
  bool aState = act.actionState;
  int16_t aVal = act.targetValue;
  const int actDelay = act.delay;

  if (act.analogMode == RULE_ANALOG_MODE_STEP) {
    if (!ctx.pinManager->isAnalogOutputPin(tPin)) {
      WARNINGF("[Rule] Rejected step action: GPIO %d is not an analog output segment", tPin);
      return;
    }

    const uint8_t resolution = ctx.pinManager->getPinPwmResolution(tPin);
    const uint16_t maxDuty = static_cast<uint16_t>((1UL << resolution) - 1UL);
    const uint16_t currentDuty = ctx.pinManager->getPinAnalogValue(tPin);
    int nextDuty = currentDuty;

    if (act.stepUnit == RULE_ANALOG_STEP_RAW) {
      nextDuty += act.targetValue;
    } else {
      const int currentPercent = (static_cast<int>(currentDuty) * 100 + (maxDuty / 2)) / maxDuty;
      int nextPercent = currentPercent + act.targetValue;
      if (nextPercent < 0) nextPercent = 0;
      if (nextPercent > 100) nextPercent = 100;
      nextDuty = (nextPercent * maxDuty + 50) / 100;
    }

    if (nextDuty < 0) nextDuty = 0;
    if (nextDuty > maxDuty) nextDuty = maxDuty;
    aVal = static_cast<int16_t>(nextDuty);
    aState = nextDuty > 0;
  } else if (act.analogMode == RULE_ANALOG_MODE_POWER) {
    if (!ctx.pinManager->isAnalogOutputPin(tPin)) {
      WARNINGF("[Rule] Rejected power action: GPIO %d is not an analog output segment", tPin);
      return;
    }
    aState = act.powerToggle ? !ctx.pinManager->getPinState(tPin) : act.actionState;
    aVal = RULE_ANALOG_VALUE_UNSET;
  }

  // Clear any existing rule action timer for the target pin
  if (ctx.appTimer != nullptr) {
    uniuno::TimerHandle existingTimer = ctx.pinManager->getRuleActionTimerIdByPin(tPin);
    if (existingTimer.isActive()) {
      existingTimer.cancel();
      ctx.pinManager->setRuleActionTimerIdByPin(tPin, uniuno::TimerHandle());
    }
  }

  switch (act.actionType) {
  case ACTION_IMMEDIATE: {
    if (aVal >= 0) {
      INFOF("[Rule] Executing IMMEDIATE analog action: Set Pin %d to duty %d", tPin, aVal);
    } else {
      INFOF("[Rule] Executing IMMEDIATE action: Set Pin %d to %s", tPin, aState ? "HIGH" : "LOW");
    }
    applyState(tPin, aState, aVal, ctx);
    break;
  }

  case ACTION_AFTER_DELAY: {
    if (aVal >= 0) {
      INFOF("[Rule] Executing AFTER_DELAY analog action: Set Pin %d to duty %d after %ds", tPin, aVal, actDelay);
    } else {
      INFOF("[Rule] Executing AFTER_DELAY action: Set Pin %d to %s after %ds", tPin, aState ? "HIGH" : "LOW", actDelay);
    }
    if (ctx.appTimer != nullptr && actDelay > 0 && actDelay <= 60) {
      scheduleDeferredRuleAction(ctx, tPin, aState, aVal, actDelay);
    } else {
      applyState(tPin, aState, aVal, ctx);
    }
    break;
  }

  case ACTION_FOR_DURATION: {
    if (aVal >= 0) {
      INFOF("[Rule] Executing FOR_DURATION analog action: Set Pin %d to duty %d for %ds", tPin, aVal, actDelay);
    } else {
      INFOF("[Rule] Executing FOR_DURATION action: Set Pin %d to %s for %ds", tPin, aState ? "HIGH" : "LOW", actDelay);
    }
    applyState(tPin, aState, aVal, ctx); // Apply immediately
    if (ctx.appTimer != nullptr && actDelay > 0 && actDelay <= 60) {
      const bool analogTarget = ctx.pinManager->isAnalogOutputPin(tPin);
      const bool reverseState = analogTarget ? false : !aState;
      const int16_t reverseAnalog = analogTarget ? static_cast<int16_t>(0) : RULE_ANALOG_VALUE_UNSET;
      scheduleDeferredRuleAction(ctx, tPin, reverseState, reverseAnalog, actDelay);
    }
    break;
  }

  default:
    break;
  }
}

} // namespace rules
} // namespace uniuno
