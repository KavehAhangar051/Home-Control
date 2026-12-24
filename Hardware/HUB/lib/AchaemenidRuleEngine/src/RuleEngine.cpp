#include "RuleEngine.h"
#include "evaluators/AnalogRangeEvaluator.h"
#include "evaluators/ConditionEvaluator.h"
#include "evaluators/DoubleClickEvaluator.h"
#include "evaluators/HoldTimeEvaluator.h"
#include "strategies/ActionStrategies.h"
#include <AppEvents.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaRuleAsm.h>
#include <Utilities/logging.h>

#if defined(ESP32) && defined(IRAM_ATTR)
#define RULE_ENGINE_IRAM IRAM_ATTR
#else
#define RULE_ENGINE_IRAM
#endif

namespace {

FORCE_INLINE uint16_t packPinPolarity(int sourcePin, bool polarity) {
  return static_cast<uint16_t>((static_cast<uint16_t>(static_cast<uint8_t>(sourcePin)) & 0xFFU) |
                               (polarity ? 0x100U : 0x000U));
}

FORCE_INLINE uint32_t packMaxHoldPayload(int sourcePin, bool polarity, int16_t maxHoldSec) {
  return static_cast<uint32_t>(packPinPolarity(sourcePin, polarity)) |
         (static_cast<uint32_t>(static_cast<uint16_t>(maxHoldSec)) << 16);
}

} // namespace

RuleEngine::RuleEngine(const RuleContext& ctx) : _ctx(ctx), _cache() {}

void RuleEngine::executeAction(const RuleAction& act, int sourcePin) {
  uniuno::rules::ActionExecutor::execute(act, sourcePin, _ctx);
}

void RuleEngine::cancelActiveHoldTimers(int sourcePin) {
  if (UNLIKELY(_ctx.pinManager == nullptr)) return;
  if (LIKELY(_ctx.appTimer != nullptr)) {
    uniuno::TimerHandle existingHoldTimer = _ctx.pinManager->getHoldTimerIdByPin(sourcePin);
    if (UNLIKELY(existingHoldTimer.isActive())) {
      existingHoldTimer.cancel();
      _ctx.pinManager->setHoldTimerIdByPin(sourcePin, uniuno::TimerHandle());
    }
  }
  _ctx.pinManager->cancelHoldRepeatByPin(sourcePin);
}

void RuleEngine::armHoldRepeatScheduler(int sourcePin, bool polarity, const RuleAction* startActions,
                                        uint16_t repeatMask, uint32_t nowMs) {
  if (UNLIKELY(_ctx.pinManager == nullptr || _ctx.appTimer == nullptr || startActions == nullptr || repeatMask == 0U)) {
    return;
  }

  PinInputState* inputState = _ctx.pinManager->ensureInputStateByPin(sourcePin);
  if (UNLIKELY(inputState == nullptr)) return;
  inputState->cancelHoldRepeat();

  uint32_t minDelayMs = 0xFFFFFFFFUL;
  uint16_t activeMask = 0U;
  uint16_t iterMask = repeatMask;

  // Iterate only hold-repeat action indices via Xtensa nsau bit-scan (O(popcount)).
  while (iterMask != 0U) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb16(iterMask);
    const uint16_t intervalMs = getHoldRepeatIntervalMs(startActions[i].requiredHoldTime);
    if (UNLIKELY(intervalMs == 0U)) continue;
    activeMask |= static_cast<uint16_t>(1U << i);
    inputState->holdRepeatNextDueMs[i] = nowMs + intervalMs;
    if (intervalMs < minDelayMs) {
      minDelayMs = intervalMs;
    }
  }

  if (UNLIKELY(activeMask == 0U)) return;

  inputState->holdRepeatActiveMask = activeMask;
  inputState->holdRepeatPolarity = polarity;
  inputState->holdRepeatActive = true;
  const uint16_t packed = packPinPolarity(sourcePin, polarity);
  // 8-byte trivial lambda -> single unrolled 4-cycle FastFunction pair copy!
  uniuno::TimerHandle repeatTid = _ctx.appTimer->setTimeout(
      [this, packed]() {
        handleHoldRepeatTick(static_cast<int>(static_cast<uint8_t>(packed & 0xFFU)), (packed & 0x100U) != 0U);
      },
      minDelayMs);
  inputState->holdRepeatTimer = repeatTid;
}

void RuleEngine::handleHoldRepeatTick(int sourcePin, bool expectedPolarity) {
  if (UNLIKELY(_ctx.pinManager == nullptr || _ctx.appTimer == nullptr || !_ctx.pinManager->hasPin(sourcePin))) {
    return;
  }

  PinInputState* inputState = _ctx.pinManager->getInputStateByPin(sourcePin);
  if (UNLIKELY(inputState == nullptr || !inputState->holdRepeatActive ||
               inputState->holdRepeatPolarity != expectedPolarity)) {
    return;
  }
  inputState->holdRepeatTimer = uniuno::TimerHandle();

  // Holding long enough to fire a periodic tick invalidates any click / double-click sequence.
  _ctx.pinManager->setClickCountByPin(sourcePin, 0U);
  uniuno::TimerHandle existingDcTimer = _ctx.pinManager->getDoubleClickTimerIdByPin(sourcePin);
  if (UNLIKELY(existingDcTimer.isActive())) {
    existingDcTimer.cancel();
    _ctx.pinManager->setDoubleClickTimerIdByPin(sourcePin, uniuno::TimerHandle());
  }

  const RuleConfig* liveRule = _ctx.pinManager->getRuleByPinPtr(sourcePin);
  if (UNLIKELY(liveRule == nullptr || !liveRule->active)) {
    inputState->cancelHoldRepeat();
    return;
  }

  const RuleAction* liveActs = expectedPolarity ? liveRule->highActions : liveRule->lowActions;
  const int liveCount = expectedPolarity ? liveRule->highActionCount : liveRule->lowActionCount;
  const int safeCount =
      (liveCount <= 0) ? 0 : ((liveCount <= MAX_RULE_ACTIONS_PER_SIDE) ? liveCount : MAX_RULE_ACTIONS_PER_SIDE);
  if (UNLIKELY(safeCount == 0)) {
    inputState->cancelHoldRepeat();
    return;
  }

  const uint16_t validRangeMask = static_cast<uint16_t>((1U << safeCount) - 1U);
  uint16_t scanMask = static_cast<uint16_t>(inputState->holdRepeatActiveMask & validRangeMask);
  const uint32_t nowMs = static_cast<uint32_t>(millis());
  uint16_t dueUncondMask = 0U;
  uint16_t dueCondMask = 0U;

  // Pass 1: Check only active hold-repeat slots (O(popcount) instead of scanning all 12 slots).
  while (scanMask != 0U) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb16(scanMask);
    const RuleAction& act = liveActs[i];
    if (UNLIKELY(act.workerOnly || !isHoldRepeatTrigger(act.requiredHoldTime))) {
      continue;
    }
    const uint16_t intervalMs = getHoldRepeatIntervalMs(act.requiredHoldTime);
    if (UNLIKELY(intervalMs == 0U)) continue;
    if (static_cast<int32_t>(nowMs - inputState->holdRepeatNextDueMs[i]) >= 0) {
      const uint16_t bit = static_cast<uint16_t>(1U << i);
      if (act.conditionCount == 0U) {
        dueUncondMask |= bit;
      } else {
        dueCondMask |= bit;
      }
      do {
        inputState->holdRepeatNextDueMs[i] += intervalMs;
      } while (static_cast<int32_t>(nowMs - inputState->holdRepeatNextDueMs[i]) >= 0);
    }
  }

  // Pass 2: Execute due actions preserving unconditional-first + single pre-action conditional snapshot.
  if ((dueUncondMask | dueCondMask) != 0U) {
    uniuno::rules::ActionExecutor::executeFromMasks(liveActs, dueUncondMask, dueCondMask, sourcePin, _ctx);
  }

  // Re-fetch inputState because an executed action could have modified/cancelled pin state.
  inputState = _ctx.pinManager->getInputStateByPin(sourcePin);
  if (UNLIKELY(inputState == nullptr || !inputState->holdRepeatActive ||
               inputState->holdRepeatPolarity != expectedPolarity)) {
    return;
  }

  uint32_t minRemainingMs = 0xFFFFFFFFUL;
  uint16_t stillActiveMask = 0U;
  uint16_t remMask = static_cast<uint16_t>(inputState->holdRepeatActiveMask & validRangeMask);
  while (remMask != 0U) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb16(remMask);
    if (UNLIKELY(liveActs[i].workerOnly || !isHoldRepeatTrigger(liveActs[i].requiredHoldTime))) {
      continue;
    }
    stillActiveMask |= static_cast<uint16_t>(1U << i);
    int32_t remaining = static_cast<int32_t>(inputState->holdRepeatNextDueMs[i] - nowMs);
    if (remaining < 1) remaining = 1;
    if (static_cast<uint32_t>(remaining) < minRemainingMs) {
      minRemainingMs = static_cast<uint32_t>(remaining);
    }
  }

  if (UNLIKELY(stillActiveMask == 0U)) {
    inputState->cancelHoldRepeat();
    return;
  }

  inputState->holdRepeatActiveMask = stillActiveMask;
  const uint16_t packed = packPinPolarity(sourcePin, expectedPolarity);
  uniuno::TimerHandle repeatTid = _ctx.appTimer->setTimeout(
      [this, packed]() {
        handleHoldRepeatTick(static_cast<int>(static_cast<uint8_t>(packed & 0xFFU)), (packed & 0x100U) != 0U);
      },
      minRemainingMs);
  inputState->holdRepeatTimer = repeatTid;
}

void RuleEngine::handleMaxHoldTimerFired(int sourcePin, bool expectedPolarity, int16_t maxHoldSec) {
  if (UNLIKELY(_ctx.pinManager == nullptr)) return;

  _ctx.pinManager->setHoldTimerIdByPin(sourcePin, uniuno::TimerHandle());
  _ctx.pinManager->setClickCountByPin(sourcePin, 0U);
  _ctx.pinManager->recordInputEvent(sourcePin, expectedPolarity, static_cast<int8_t>(maxHoldSec),
                                    static_cast<uint32_t>(millis()));

  const RuleConfig* liveRule = _ctx.pinManager->getRuleByPinPtr(sourcePin);
  if (LIKELY(liveRule != nullptr && liveRule->active)) {
    const RuleAction* liveActs = expectedPolarity ? liveRule->highActions : liveRule->lowActions;
    const int liveCount = expectedPolarity ? liveRule->highActionCount : liveRule->lowActionCount;

    uniuno::rules::CompiledPinRuleSlot* slot = _cache.acquireDigitalSlot(sourcePin, *liveRule, _ctx.pinManager);
    uint16_t uncondMask = 0U;
    uint16_t condMask = 0U;
    if (LIKELY(slot != nullptr && slot->digitalSides[expectedPolarity ? 1 : 0].getMasksForHoldTime(
                                      static_cast<int>(maxHoldSec), uncondMask, condMask))) {
      uniuno::rules::ActionExecutor::executeFromMasks(liveActs, uncondMask, condMask, sourcePin, _ctx);
    } else {
      uniuno::rules::ActionExecutor::executeMatchingHold(liveActs, liveCount, static_cast<int>(maxHoldSec), sourcePin,
                                                         _ctx);
    }
  }
  _ctx.pinManager->setIsHandledByPin(sourcePin, true);
}

/**
 * @brief Handle input pin state transitions (digital or legacy analog threshold crossings)
 * and evaluate configured single-click, double-click, hold-time, and hold-repeat rules.
 */
HOT_PATH RULE_ENGINE_IRAM void RuleEngine::handleInput(int sourcePin, bool newState, unsigned long durationSec,
                                                      const RuleConfig& rule) {
  INFOF(FMT_COMPILE("[Input] Pin {:d} state changed to {} (duration: {:d}s)"), sourcePin, newState ? "HIGH" : "LOW",
        durationSec);

  const uint32_t nowMs = (_ctx.pinManager != nullptr) ? static_cast<uint32_t>(millis()) : 0U;

  // Resolve O(1) PSRAM compiled plan for PinManager-owned rules (or single-pass compile for ad-hoc rules).
  uniuno::rules::CompiledPinRuleSlot* cachedSlot = (rule.active && _ctx.pinManager != nullptr)
                                                       ? _cache.acquireDigitalSlot(sourcePin, rule, _ctx.pinManager)
                                                       : nullptr;

  const RuleAction* startActions = newState ? rule.highActions : rule.lowActions;
  const int startCount = newState ? rule.highActionCount : rule.lowActionCount;

  uniuno::rules::CompiledDigitalSidePlan stackStartPlan;
  const uniuno::rules::CompiledDigitalSidePlan* startPlan = nullptr;
  if (LIKELY(rule.active)) {
    if (LIKELY(cachedSlot != nullptr)) {
      startPlan = &cachedSlot->digitalSides[newState ? 1 : 0];
    } else {
      uniuno::rules::CompiledDigitalSidePlan::compile(startActions, startCount, stackStartPlan);
      startPlan = &stackStartPlan;
    }
  }

  const bool hasStartDoubleClick = (startPlan != nullptr) && (startPlan->doubleClickMask != 0U);

  if (LIKELY(_ctx.pinManager != nullptr)) {
    const bool alreadyHandled = _ctx.pinManager->getIsHandledByPin(sourcePin);
    if (durationSec >= 2UL && !alreadyHandled) {
      const int8_t bracket = uniuno::xtensa_asm::asm_hold_bracket(durationSec);
      _ctx.pinManager->recordInputEvent(sourcePin, !newState, bracket, nowMs);
    }

    if (LIKELY(!hasStartDoubleClick)) {
      _ctx.pinManager->recordInputEvent(sourcePin, newState, 0, nowMs);
      _ctx.pinManager->recordPassiveQuickInput(sourcePin, newState, durationSec, nowMs);
    }
  }

  if (UNLIKELY(!rule.active)) return;

  // Only allocate and dispatch CloudRuleEventRequestEvent when this polarity has worker-only actions!
  if (UNLIKELY(startPlan->workerMask != 0U && _ctx.eventBus != nullptr && _ctx.pinManager != nullptr)) {
    CloudRuleEventRequestEvent workerEvent{sourcePin, newState};
    uint16_t wMask = startPlan->workerMask;
    while (wMask != 0U && workerEvent.workerActionCount < MAX_RULE_ACTIONS_PER_SIDE) {
      const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb16(wMask);
      const RuleAction& action = startActions[i];
      CloudRuleActionResult& result = workerEvent.workerActions[workerEvent.workerActionCount++];
      result.index = action.actionIndex;
      result.hasLocalConditions = action.conditionCount > 0U;
      const bool conditionsPassed = uniuno::rules::ConditionEvaluator::evaluateAll(
          action.conditions, action.conditionCount, action.conditionLogic, _ctx.pinManager);
      // For AND guards, a failed local condition makes the whole rule impossible;
      // for OR guards, the Worker may still satisfy the remote time condition.
      if (!conditionsPassed && !(action.workerHasTimeCondition && action.conditionLogic == COND_LOGIC_OR)) {
        --workerEvent.workerActionCount;
        continue;
      }
      result.conditionsPassed = conditionsPassed;
    }
    if (workerEvent.workerActionCount > 0U) {
      _ctx.eventBus->dispatch(workerEvent);
    }
  }

  // Evaluate local actions independently; ActionExecutor excludes worker-only entries.
  if (LIKELY(_ctx.pinManager != nullptr)) {
    uniuno::rules::HoldTimeEvaluator holdEval(_ctx);
    uniuno::rules::DoubleClickEvaluator dcEval(_ctx);

    // Cancel any pending discrete hold and periodic hold-repeat timers for this pin
    cancelActiveHoldTimers(sourcePin);

    // A. Process release of the previous state (unless already executed by hold timer or double-click)
    if (!_ctx.pinManager->getIsHandledByPin(sourcePin)) {
      const bool releasedState = !newState;
      const RuleAction* releaseActions = newState ? rule.lowActions : rule.highActions;
      const int releaseCount = newState ? rule.lowActionCount : rule.highActionCount;

      if (releaseCount > 0) {
        uniuno::rules::CompiledDigitalSidePlan stackReleasePlan;
        const uniuno::rules::CompiledDigitalSidePlan* releasePlan = nullptr;
        if (LIKELY(cachedSlot != nullptr)) {
          releasePlan = &cachedSlot->digitalSides[releasedState ? 1 : 0];
        } else {
          uniuno::rules::CompiledDigitalSidePlan::compile(releaseActions, releaseCount, stackReleasePlan);
          releasePlan = &stackReleasePlan;
        }

        const bool consumedByDoubleClickWindow =
            dcEval.onStateReleaseFast(sourcePin, releasedState, durationSec, releasePlan->doubleClickMask != 0U, nowMs);
        if (!consumedByDoubleClickWindow) {
          holdEval.processRelease(releaseActions, *releasePlan, durationSec, sourcePin);
        }
      }
    }
    _ctx.pinManager->setIsHandledByPin(sourcePin, false);

    // B. Check if entering `newState` completes a Double Click
    if (UNLIKELY(hasStartDoubleClick) &&
        dcEval.onStateStartWithMask(sourcePin, newState, startActions, startPlan->doubleClickMask, nowMs)) {
      return;
    }

    // C. Process starting actions for the new state (immediate, discrete holds, and periodic hold-repeat)
    if (startPlan->safeCount > 0U) {
      const int16_t maxPositiveHold = startPlan->maxPositiveHold;
      const int8_t maxPositiveIdx = startPlan->maxPositiveIdx;

      if (LIKELY(!hasStartDoubleClick) && (startPlan->immediateUncondMask | startPlan->immediateCondMask) != 0U) {
        const bool executedImmediate = uniuno::rules::ActionExecutor::executeFromMasks(
            startActions, startPlan->immediateUncondMask, startPlan->immediateCondMask, sourcePin, _ctx);
        if (executedImmediate && maxPositiveHold == 0) {
          _ctx.pinManager->setIsHandledByPin(sourcePin, true);
        }
      }

      // Schedule hold timer for the largest configured discrete hold duration so it fires
      // as soon as that maximum duration elapses without waiting for release, while shorter
      // holds remain evaluable on earlier release and hold-repeat runs independently until release.
      if (maxPositiveHold > 0 && maxPositiveIdx >= 0 && _ctx.appTimer != nullptr) {
        _ctx.pinManager->setPendingHoldAction(sourcePin, startActions[maxPositiveIdx]);
        const uint32_t packed = packMaxHoldPayload(sourcePin, newState, maxPositiveHold);
        // 8-byte trivial lambda -> single unrolled 4-cycle FastFunction pair copy!
        uniuno::TimerHandle tid = _ctx.appTimer->setTimeout(
            [this, packed]() {
              handleMaxHoldTimerFired(static_cast<int>(static_cast<uint8_t>(packed & 0xFFU)), (packed & 0x100U) != 0U,
                                      static_cast<int16_t>(packed >> 16));
            },
            static_cast<uint32_t>(maxPositiveHold) * 1000UL);
        _ctx.pinManager->setHoldTimerIdByPin(sourcePin, tid);
      }

      if (startPlan->holdRepeatMask != 0U && _ctx.appTimer != nullptr) {
        armHoldRepeatScheduler(sourcePin, newState, startActions, startPlan->holdRepeatMask, nowMs);
      }
    }
  }
}

/**
 * @brief Handle analog_input value readings and evaluate all independent multi-range rules [min..max].
 */
HOT_PATH void RuleEngine::handleAnalogInput(const AnalogInputChange& change, const RuleConfig& rule) {
  if (LIKELY(rule.active && rule.analogRangeCount > 0U && _ctx.pinManager != nullptr)) {
    uniuno::rules::AnalogRangeEvaluator rangeEval(_ctx, &_cache);
    rangeEval.evaluate(change.pin, change.value, change.resolution, rule);
  }
}
