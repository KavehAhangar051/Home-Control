#include "ActionStrategies.h"
#include "../evaluators/ConditionEvaluator.h"
#include <AppEvents.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaRuleAsm.h>
#include <Utilities/logging.h>

namespace uniuno {
namespace rules {

namespace {

/**
 * @brief Compact 8-byte payload for deferred timer lambdas so FastFunction SBO copies
 *        minimized 8-byte pairs on timer queue inserts and shifts.
 */
struct DeferredActionPayload {
  int16_t analogValue;
  int16_t stepDelta;
  int8_t targetPin;
  uint8_t packedFlags; // bit0=state, bits1..2=analogMode, bit3=stepUnit, bit4=powerToggle

  FORCE_INLINE bool stateToApply() const { return (packedFlags & 0x01U) != 0U; }
  FORCE_INLINE RuleAnalogMode analogMode() const { return static_cast<RuleAnalogMode>((packedFlags >> 1) & 0x03U); }
  FORCE_INLINE RuleAnalogStepUnit stepUnit() const {
    return ((packedFlags & 0x08U) != 0U) ? RULE_ANALOG_STEP_RAW : RULE_ANALOG_STEP_PERCENT;
  }
  FORCE_INLINE bool powerToggle() const { return (packedFlags & 0x10U) != 0U; }

  static FORCE_INLINE DeferredActionPayload make(int targetPin, bool state, int16_t analogVal, RuleAnalogMode mode,
                                                 int16_t stepDelta, RuleAnalogStepUnit unit, bool powerToggle) {
    DeferredActionPayload p;
    p.analogValue = analogVal;
    p.stepDelta = stepDelta;
    p.targetPin = static_cast<int8_t>(targetPin);
    p.packedFlags =
        static_cast<uint8_t>((state ? 0x01U : 0x00U) | ((static_cast<uint8_t>(mode) & 0x03U) << 1) |
                             ((unit == RULE_ANALOG_STEP_RAW) ? 0x08U : 0x00U) | (powerToggle ? 0x10U : 0x00U));
    return p;
  }
};

/**
 * @brief Lightweight zero-copy view over either RuleAction or AnalogRangeAction,
 *        eliminating 44-byte stack construction of RuleAction::conditions[4].
 */
struct ActionDispatchView {
  const RuleEffectConfig* effect;
  int16_t targetValue;
  int8_t targetPin;
  uint8_t delay;
  RuleActionType actionType;
  RuleAnalogMode analogMode;
  RuleAnalogStepUnit stepUnit;
  bool actionState;
  bool powerToggle;
};

/**
 * @brief Helper to update physical pin state (digital or analog PWM) and dispatch state change event.
 */
HOT_PATH void applyState(int targetPin, bool stateToApply, int16_t analogValue, RuleContext& ctx,
                         bool coalesceTelemetry = false) {
  if (UNLIKELY(ctx.pinManager == nullptr)) return;

  // Normal rule transition cancels any active lighting effect on this pin without overriding the new target state.
  if (LIKELY(ctx.eventBus != nullptr)) {
    LightingEffectCommandEvent stopFx = LightingEffectCommandEvent::stopSingle(targetPin, false);
    ctx.eventBus->dispatch(stopFx);
  }

  // An independent automation transition supersedes any Dashboard auto-off timer.
  uniuno::TimerHandle autoOff = ctx.pinManager->getTimerIdByPin(targetPin);
  if (UNLIKELY(autoOff.isActive())) {
    autoOff.cancel();
    ctx.pinManager->setTimerIdByPin(targetPin, uniuno::TimerHandle());
  }

  bool applied = false;
  if (analogValue >= 0) {
    if (UNLIKELY(!ctx.pinManager->isAnalogOutputPin(targetPin))) {
      WARNINGF("[Rule] Rejected PWM action: GPIO %d is not an analog output segment", targetPin);
      return;
    }
    applied = ctx.pinManager->setPinAnalogValue(targetPin, static_cast<uint16_t>(analogValue));
  } else {
    applied = ctx.pinManager->setPinState(targetPin, stateToApply);
  }

  if (LIKELY(applied)) {
    if (LIKELY(ctx.eventBus != nullptr)) {
      const bool actualState = ctx.pinManager->getPinState(targetPin);
      const int16_t actualAnalog = ctx.pinManager->getPinAnalogValue(targetPin);
      const uint8_t actualRes = ctx.pinManager->getPinPwmResolution(targetPin);
      PinStateChangedEvent changed{targetPin,    actualState, true, PinStateChangeOrigin::Automation,
                                   actualAnalog, actualRes};
      if (coalesceTelemetry) {
        // Collapse rapid proportional PWM tracking bursts per pin in the lock-free async ring.
        ctx.eventBus->postCoalesced(changed, static_cast<uint32_t>(targetPin) + 1U, uniuno::EventPriority::Normal);
      } else {
        ctx.eventBus->dispatch(changed);
      }
    }
  } else {
    WARNINGF("[Rule] Action failed: target GPIO %d is not registered as an output segment", targetPin);
  }
}

/**
 * @brief Division-free, branchless-clamped signed step resolver against current PWM duty.
 */
HOT_PATH int16_t resolveAnalogStepValue(PinManager* pinManager, int targetPin, int16_t stepDelta,
                                        RuleAnalogStepUnit stepUnit, bool& stateToApply) {
  if (UNLIKELY(pinManager == nullptr || !pinManager->isAnalogOutputPin(targetPin))) {
    return RULE_ANALOG_VALUE_UNSET;
  }

  const uint8_t resolution = pinManager->getPinPwmResolution(targetPin);
  if (UNLIKELY(resolution == 0U || resolution > MAX_PWM_RESOLUTION)) {
    return RULE_ANALOG_VALUE_UNSET;
  }

  const uint16_t maxDuty = static_cast<uint16_t>((1UL << resolution) - 1UL);
  if (UNLIKELY(maxDuty == 0U)) {
    return RULE_ANALOG_VALUE_UNSET;
  }

  const int32_t currentDuty = uniuno::xtensa_asm::asm_clamp_i32(
      static_cast<int32_t>(pinManager->getPinAnalogValue(targetPin)), 0, static_cast<int32_t>(maxDuty));

  int32_t nextDuty;
  if (stepUnit == RULE_ANALOG_STEP_RAW) {
    nextDuty = currentDuty + static_cast<int32_t>(stepDelta);
  } else {
    // Exact division by maxDuty = (2^resolution - 1) and by 100 with zero hardware/software div!
    const uint32_t currentPercent = uniuno::xtensa_asm::asm_div_pow2m1_u32(
        static_cast<uint32_t>(currentDuty) * 100UL + (static_cast<uint32_t>(maxDuty) >> 1), resolution);
    const int32_t nextPercent = uniuno::xtensa_asm::asm_clamp_i32(
        static_cast<int32_t>(currentPercent) + static_cast<int32_t>(stepDelta), 0, 100);
    nextDuty = static_cast<int32_t>(
        uniuno::xtensa_asm::asm_div100_u32(static_cast<uint32_t>(nextPercent) * static_cast<uint32_t>(maxDuty) + 50UL));
  }

  nextDuty = uniuno::xtensa_asm::asm_clamp_i32(nextDuty, 0, static_cast<int32_t>(maxDuty));
  stateToApply = nextDuty > 0;
  return static_cast<int16_t>(nextDuty);
}

void dispatchLightingEffectTrigger(int targetPin, const RuleEffectConfig& effectCfg, uint16_t durationSec,
                                   RuleContext& ctx) {
  if (UNLIKELY(ctx.pinManager == nullptr || ctx.eventBus == nullptr)) return;

  uniuno::TimerHandle autoOff = ctx.pinManager->getTimerIdByPin(targetPin);
  if (UNLIKELY(autoOff.isActive())) {
    autoOff.cancel();
    ctx.pinManager->setTimerIdByPin(targetPin, uniuno::TimerHandle());
  }

  LightingEffectCommandEvent evt = LightingEffectCommandEvent::startSingle(targetPin, effectCfg, durationSec);
  ctx.eventBus->dispatch(evt);
}

/**
 * @brief Shared helper to schedule a deferred rule action timer (used by AFTER_DELAY and FOR_DURATION).
 */
void scheduleDeferredRuleAction(RuleContext& ctx, int targetPin, bool stateToApply, int16_t analogValue, int actDelay,
                                RuleAnalogMode analogMode = RULE_ANALOG_MODE_SET, int16_t stepDelta = 0,
                                RuleAnalogStepUnit stepUnit = RULE_ANALOG_STEP_PERCENT, bool powerToggle = false) {
  ctx.pinManager->setPendingRuleActionState(targetPin, stateToApply);
  ctx.pinManager->setPendingRuleActionAnalogValue(targetPin, analogValue);
  const DeferredActionPayload payload =
      DeferredActionPayload::make(targetPin, stateToApply, analogValue, analogMode, stepDelta, stepUnit, powerToggle);
  uniuno::TimerHandle newTimer = ctx.appTimer->setTimeout(
      [ctx, payload]() mutable {
        const int tPin = static_cast<int>(payload.targetPin);
        if (LIKELY(ctx.pinManager != nullptr)) {
          ctx.pinManager->setRuleActionTimerIdByPin(tPin, uniuno::TimerHandle());
          ctx.pinManager->setPendingRuleActionAnalogValue(tPin, RULE_ANALOG_VALUE_UNSET);
        }

        bool resolvedState = payload.stateToApply();
        int16_t resolvedAnalog = payload.analogValue;
        const RuleAnalogMode mode = payload.analogMode();
        if (mode == RULE_ANALOG_MODE_STEP) {
          resolvedAnalog =
              resolveAnalogStepValue(ctx.pinManager, tPin, payload.stepDelta, payload.stepUnit(), resolvedState);
          if (resolvedAnalog < 0) return;
        } else if (mode == RULE_ANALOG_MODE_POWER) {
          if (ctx.pinManager == nullptr || !ctx.pinManager->isAnalogOutputPin(tPin)) return;
          resolvedState = payload.powerToggle() ? !ctx.pinManager->getPinState(tPin) : payload.stateToApply();
          resolvedAnalog = RULE_ANALOG_VALUE_UNSET;
        }

        applyState(tPin, resolvedState, resolvedAnalog, ctx);
      },
      static_cast<unsigned long>(actDelay) * 1000UL);
  ctx.pinManager->setRuleActionTimerIdByPin(targetPin, newTimer);
}

HOT_PATH void executeDispatchView(const ActionDispatchView& act, RuleContext& ctx) {
  if (UNLIKELY(act.targetPin < 0 || ctx.pinManager == nullptr)) return;

  const int tPin = static_cast<int>(act.targetPin);
  bool aState = act.actionState;
  int16_t aVal = act.targetValue;
  const int actDelay = static_cast<int>(act.delay);

  bool originalState = false;
  int16_t originalAnalog = RULE_ANALOG_VALUE_UNSET;
  const bool needsOriginal = (act.analogMode == RULE_ANALOG_MODE_POWER) || (act.actionType == ACTION_FOR_DURATION);
  if (needsOriginal) {
    originalState = ctx.pinManager->getPinState(tPin);
    originalAnalog = ctx.pinManager->getPinAnalogValue(tPin);
  }

  if (act.analogMode == RULE_ANALOG_MODE_STEP) {
    if (UNLIKELY(!ctx.pinManager->isAnalogOutputPin(tPin))) {
      WARNINGF("[Rule] Rejected step action: GPIO %d is not an analog output segment", tPin);
      return;
    }
    aVal = resolveAnalogStepValue(ctx.pinManager, tPin, act.targetValue, act.stepUnit, aState);
    if (UNLIKELY(aVal < 0)) return;
  } else if (act.analogMode == RULE_ANALOG_MODE_POWER) {
    if (UNLIKELY(!ctx.pinManager->isAnalogOutputPin(tPin))) {
      WARNINGF("[Rule] Rejected power action: GPIO %d is not an analog output segment", tPin);
      return;
    }
    aState = act.powerToggle ? !originalState : act.actionState;
    aVal = RULE_ANALOG_VALUE_UNSET;
  }

  // Clear any existing rule action timer for the target pin
  if (LIKELY(ctx.appTimer != nullptr)) {
    uniuno::TimerHandle existingTimer = ctx.pinManager->getRuleActionTimerIdByPin(tPin);
    if (UNLIKELY(existingTimer.isActive())) {
      existingTimer.cancel();
      ctx.pinManager->setRuleActionTimerIdByPin(tPin, uniuno::TimerHandle());
    }
  }

  if (UNLIKELY(act.analogMode == RULE_ANALOG_MODE_EFFECT)) {
    const RuleEffectConfig fxCfg = *act.effect;
    if (act.actionType == ACTION_AFTER_DELAY && ctx.appTimer != nullptr && actDelay > 0 && actDelay <= 60) {
      const int8_t pinByte = act.targetPin;
      uniuno::TimerHandle delayedFx = ctx.appTimer->setTimeout(
          [ctx, pinByte, fxCfg]() mutable {
            const int target = static_cast<int>(pinByte);
            if (LIKELY(ctx.pinManager != nullptr)) {
              ctx.pinManager->setRuleActionTimerIdByPin(target, uniuno::TimerHandle());
            }
            dispatchLightingEffectTrigger(target, fxCfg, 0U, ctx);
          },
          static_cast<unsigned long>(actDelay) * 1000UL);
      ctx.pinManager->setRuleActionTimerIdByPin(tPin, delayedFx);
    } else {
      const uint16_t durSec = (act.actionType == ACTION_FOR_DURATION && actDelay > 0 && actDelay <= 60)
                                  ? static_cast<uint16_t>(actDelay)
                                  : 0U;
      dispatchLightingEffectTrigger(tPin, fxCfg, durSec, ctx);
    }
    return;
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
      scheduleDeferredRuleAction(ctx, tPin, aState, aVal, actDelay, act.analogMode, act.targetValue, act.stepUnit,
                                 act.powerToggle);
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
    applyState(tPin, aState, aVal, ctx);
    if (ctx.appTimer != nullptr && actDelay > 0 && actDelay <= 60) {
      const bool analogTarget = ctx.pinManager->isAnalogOutputPin(tPin);
      const bool restorePrevious =
          analogTarget && (act.analogMode == RULE_ANALOG_MODE_STEP || act.analogMode == RULE_ANALOG_MODE_POWER);
      const bool reverseState = restorePrevious ? originalState : (analogTarget ? false : !aState);
      const int16_t reverseAnalog = analogTarget
                                        ? (restorePrevious && originalState ? originalAnalog : static_cast<int16_t>(0))
                                        : RULE_ANALOG_VALUE_UNSET;
      scheduleDeferredRuleAction(ctx, tPin, reverseState, reverseAnalog, actDelay);
    }
    break;
  }

  default:
    break;
  }
}

} // namespace

HOT_PATH void ActionExecutor::execute(const RuleAction& act, int sourcePin, RuleContext& ctx) {
  if (UNLIKELY(act.workerOnly || act.targetPin < 0 || ctx.pinManager == nullptr)) return;
  if (!ConditionEvaluator::evaluateAll(act.conditions, act.conditionCount, act.conditionLogic, ctx.pinManager)) {
    return;
  }
  executeUnchecked(act, sourcePin, ctx);
}

HOT_PATH void ActionExecutor::applyProportionalAnalog(int targetPin, uint16_t targetDuty, RuleContext& ctx) {
  if (UNLIKELY(ctx.pinManager == nullptr || !ctx.pinManager->isAnalogOutputPin(targetPin))) return;
  const int16_t clamped = targetDuty > MAX_ANALOG_OUTPUT_VALUE ? static_cast<int16_t>(MAX_ANALOG_OUTPUT_VALUE)
                                                               : static_cast<int16_t>(targetDuty);
  applyState(targetPin, clamped > 0, clamped, ctx, true);
}

HOT_PATH bool ActionExecutor::executeFromMasks(const RuleAction* actions, uint16_t uncondMask, uint16_t condMask,
                                               int sourcePin, RuleContext& ctx) {
  if (UNLIKELY(actions == nullptr || ctx.pinManager == nullptr || (uncondMask | condMask) == 0U)) {
    return false;
  }

  bool anyExecuted = false;

  // Pass 1: Unconditional actions always execute first (O(popcount) via Xtensa nsau).
  uint16_t uMask = uncondMask;
  while (uMask != 0U) {
    const uint8_t idx = uniuno::xtensa_asm::asm_pop_lsb16(uMask);
    executeUnchecked(actions[idx], sourcePin, ctx);
    anyExecuted = true;
  }

  // Pass 2: Evaluate conditional actions against one pre-action snapshot, then dispatch passing actions.
  if (condMask != 0U) {
    uint16_t cMask = condMask;
    uint16_t passMask = 0U;
    while (cMask != 0U) {
      const uint8_t idx = uniuno::xtensa_asm::asm_pop_lsb16(cMask);
      const RuleAction& act = actions[idx];
      if (ConditionEvaluator::evaluateAll(act.conditions, act.conditionCount, act.conditionLogic, ctx.pinManager)) {
        passMask |= static_cast<uint16_t>(1U << idx);
      }
    }
    while (passMask != 0U) {
      const uint8_t idx = uniuno::xtensa_asm::asm_pop_lsb16(passMask);
      executeUnchecked(actions[idx], sourcePin, ctx);
      anyExecuted = true;
    }
  }

  return anyExecuted;
}

HOT_PATH bool ActionExecutor::executeMatchingHold(const RuleAction* actions, int count, int matchHoldTime,
                                                  int sourcePin, RuleContext& ctx) {
  if (UNLIKELY(actions == nullptr || count <= 0 || ctx.pinManager == nullptr)) return false;

  const int safeCount = (count <= MAX_RULE_ACTIONS_PER_SIDE) ? count : MAX_RULE_ACTIONS_PER_SIDE;
  uint16_t uncondMask = 0U;
  uint16_t condMask = 0U;

  // Single pass classifies matching actions into unconditional and conditional bitmasks.
  for (int i = 0; i < safeCount; ++i) {
    if (!actions[i].workerOnly && actions[i].requiredHoldTime == matchHoldTime) {
      const uint16_t bit = static_cast<uint16_t>(1U << i);
      if (actions[i].conditionCount == 0U) {
        uncondMask |= bit;
      } else {
        condMask |= bit;
      }
    }
  }

  return executeFromMasks(actions, uncondMask, condMask, sourcePin, ctx);
}

HOT_PATH void ActionExecutor::executeUnchecked(const RuleAction& act, int sourcePin, RuleContext& ctx) {
  (void)sourcePin;
  if (UNLIKELY(act.workerOnly)) return;
  const ActionDispatchView view{&act.effect,    act.targetValue, act.targetPin,   act.delay,      act.actionType,
                                act.analogMode, act.stepUnit,    act.actionState, act.powerToggle};
  executeDispatchView(view, ctx);
}

HOT_PATH void ActionExecutor::executeUnchecked(const AnalogRangeAction& act, int sourcePin, RuleContext& ctx) {
  (void)sourcePin;
  const ActionDispatchView view{&act.effect,    act.targetValue, act.targetPin,   act.delay,      act.actionType,
                                act.analogMode, act.stepUnit,    act.actionState, act.powerToggle};
  executeDispatchView(view, ctx);
}

} // namespace rules
} // namespace uniuno
