#include "RuleEngine.h"
#include <Utilities/logging.h>
#include <AppEvents.h>
#include "evaluators/HoldTimeEvaluator.h"
#include "evaluators/DoubleClickEvaluator.h"
#include "evaluators/AnalogRangeEvaluator.h"
#include "evaluators/ConditionEvaluator.h"
#include "strategies/ActionStrategies.h"
#include <Optimization/CompilerTraits.h>

RuleEngine::RuleEngine(const RuleContext& ctx) : _ctx(ctx) {}

void RuleEngine::executeAction(const RuleAction& act, int sourcePin) {
  uniuno::rules::ActionExecutor::execute(act, sourcePin, _ctx);
}

void RuleEngine::cancelActiveHoldTimers(int sourcePin) {
  if (_ctx.pinManager == nullptr) return;
  if (_ctx.appTimer != nullptr) {
    uniuno::TimerHandle existingHoldTimer = _ctx.pinManager->getHoldTimerIdByPin(sourcePin);
    if (existingHoldTimer.isActive()) {
      existingHoldTimer.cancel();
      _ctx.pinManager->setHoldTimerIdByPin(sourcePin, uniuno::TimerHandle());
    }
  }
  _ctx.pinManager->cancelHoldRepeatByPin(sourcePin);
}

void RuleEngine::armHoldRepeatScheduler(int sourcePin, bool polarity, const RuleAction* startActions, int startCount) {
  if (_ctx.pinManager == nullptr || _ctx.appTimer == nullptr || startActions == nullptr || startCount <= 0) {
    return;
  }

  PinInputState* inputState = _ctx.pinManager->ensureInputStateByPin(sourcePin);
  if (inputState == nullptr) return;
  inputState->cancelHoldRepeat();

  const int safeCount = (startCount <= MAX_RULE_ACTIONS_PER_SIDE) ? startCount : MAX_RULE_ACTIONS_PER_SIDE;
  const uint32_t nowMs = static_cast<uint32_t>(millis());
  uint32_t minDelayMs = 0xFFFFFFFFUL;
  uint16_t activeMask = 0;

  for (int i = 0; i < safeCount; ++i) {
    if (startActions[i].workerOnly || !isHoldRepeatTrigger(startActions[i].requiredHoldTime)) {
      continue;
    }
    const uint16_t intervalMs = getHoldRepeatIntervalMs(startActions[i].requiredHoldTime);
    if (intervalMs == 0U) continue;
    activeMask |= static_cast<uint16_t>(1U << i);
    inputState->holdRepeatNextDueMs[i] = nowMs + intervalMs;
    if (intervalMs < minDelayMs) {
      minDelayMs = intervalMs;
    }
  }

  if (activeMask == 0U) return;

  inputState->holdRepeatActiveMask = activeMask;
  inputState->holdRepeatPolarity = polarity;
  inputState->holdRepeatActive = true;
  uniuno::TimerHandle repeatTid = _ctx.appTimer->setTimeout(
      [this, sourcePin, polarity]() { handleHoldRepeatTick(sourcePin, polarity); }, minDelayMs);
  inputState->holdRepeatTimer = repeatTid;
}

void RuleEngine::handleHoldRepeatTick(int sourcePin, bool expectedPolarity) {
  if (_ctx.pinManager == nullptr || _ctx.appTimer == nullptr || !_ctx.pinManager->hasPin(sourcePin)) {
    return;
  }

  PinInputState* inputState = _ctx.pinManager->getInputStateByPin(sourcePin);
  if (inputState == nullptr || !inputState->holdRepeatActive || inputState->holdRepeatPolarity != expectedPolarity) {
    return;
  }
  inputState->holdRepeatTimer = uniuno::TimerHandle();

  // Holding long enough to fire a periodic tick invalidates any click / double-click sequence.
  _ctx.pinManager->setClickCountByPin(sourcePin, 0);
  uniuno::TimerHandle existingDcTimer = _ctx.pinManager->getDoubleClickTimerIdByPin(sourcePin);
  if (existingDcTimer.isActive()) {
    existingDcTimer.cancel();
    _ctx.pinManager->setDoubleClickTimerIdByPin(sourcePin, uniuno::TimerHandle());
  }

  const RuleConfig* liveRule = _ctx.pinManager->getRuleByPinPtr(sourcePin);
  if (liveRule == nullptr || !liveRule->active) {
    inputState->cancelHoldRepeat();
    return;
  }

  const RuleAction* liveActs = expectedPolarity ? liveRule->highActions : liveRule->lowActions;
  const int liveCount = expectedPolarity ? liveRule->highActionCount : liveRule->lowActionCount;
  const int safeCount = (liveCount <= 0) ? 0 : ((liveCount <= MAX_RULE_ACTIONS_PER_SIDE) ? liveCount
                                                                                       : MAX_RULE_ACTIONS_PER_SIDE);
  if (safeCount == 0) {
    inputState->cancelHoldRepeat();
    return;
  }

  const uint32_t nowMs = static_cast<uint32_t>(millis());
  uint16_t dueMask = 0;

  for (int i = 0; i < safeCount; ++i) {
    const uint16_t bit = static_cast<uint16_t>(1U << i);
    if ((inputState->holdRepeatActiveMask & bit) == 0U || liveActs[i].workerOnly ||
        !isHoldRepeatTrigger(liveActs[i].requiredHoldTime)) {
      continue;
    }
    const uint16_t intervalMs = getHoldRepeatIntervalMs(liveActs[i].requiredHoldTime);
    if (intervalMs == 0U) continue;
    if (static_cast<int32_t>(nowMs - inputState->holdRepeatNextDueMs[i]) >= 0) {
      dueMask |= bit;
      while (static_cast<int32_t>(nowMs - inputState->holdRepeatNextDueMs[i]) >= 0) {
        inputState->holdRepeatNextDueMs[i] += intervalMs;
      }
    }
  }

  if (dueMask != 0U) {
    // Preserve unconditional-first invariant and single pre-action snapshot for conditional guards.
    for (int i = 0; i < safeCount; ++i) {
      if ((dueMask & static_cast<uint16_t>(1U << i)) != 0U && liveActs[i].conditionCount == 0) {
        uniuno::rules::ActionExecutor::executeUnchecked(liveActs[i], sourcePin, _ctx);
      }
    }

    uint16_t condPassMask = 0;
    for (int i = 0; i < safeCount; ++i) {
      const uint16_t bit = static_cast<uint16_t>(1U << i);
      if ((dueMask & bit) != 0U && liveActs[i].conditionCount > 0 &&
          uniuno::rules::ConditionEvaluator::evaluateAll(liveActs[i].conditions, liveActs[i].conditionCount,
                                                         liveActs[i].conditionLogic, _ctx.pinManager)) {
        condPassMask |= bit;
      }
    }

    for (int i = 0; i < safeCount; ++i) {
      if ((condPassMask & static_cast<uint16_t>(1U << i)) != 0U) {
        uniuno::rules::ActionExecutor::executeUnchecked(liveActs[i], sourcePin, _ctx);
      }
    }
  }

  inputState = _ctx.pinManager->getInputStateByPin(sourcePin);
  if (inputState == nullptr || !inputState->holdRepeatActive || inputState->holdRepeatPolarity != expectedPolarity) {
    return;
  }

  uint32_t minRemainingMs = 0xFFFFFFFFUL;
  uint16_t stillActiveMask = 0;
  for (int i = 0; i < safeCount; ++i) {
    const uint16_t bit = static_cast<uint16_t>(1U << i);
    if ((inputState->holdRepeatActiveMask & bit) == 0U || liveActs[i].workerOnly ||
        !isHoldRepeatTrigger(liveActs[i].requiredHoldTime)) {
      continue;
    }
    stillActiveMask |= bit;
    int32_t remaining = static_cast<int32_t>(inputState->holdRepeatNextDueMs[i] - nowMs);
    if (remaining < 1) remaining = 1;
    if (static_cast<uint32_t>(remaining) < minRemainingMs) {
      minRemainingMs = static_cast<uint32_t>(remaining);
    }
  }

  if (stillActiveMask == 0U) {
    inputState->cancelHoldRepeat();
    return;
  }

  inputState->holdRepeatActiveMask = stillActiveMask;
  uniuno::TimerHandle repeatTid = _ctx.appTimer->setTimeout(
      [this, sourcePin, expectedPolarity]() { handleHoldRepeatTick(sourcePin, expectedPolarity); }, minRemainingMs);
  inputState->holdRepeatTimer = repeatTid;
}

// NOTE: onTimerExpired() was a TimerExpiredEvent event-bus fallback path.
// Audit confirmed it is never registered to the event dispatcher (no
// eventBus->on<TimerExpiredEvent>(...) call found anywhere in the project).
// All timer expirations are handled via inline setTimeout lambdas in
// handleInput() and ActionExecutor::execute(). Dead code — removed.

/**
 * @brief Handle input pin state transitions (digital or legacy analog threshold crossings)
 * and evaluate configured single-click, double-click, and hold-time rules.
 */
HOT_PATH void RuleEngine::handleInput(int sourcePin, bool newState, unsigned long durationSec, const RuleConfig& rule) {
  INFOF("[Input] Pin %d state changed to %s (duration: %lus)", sourcePin, newState ? "HIGH" : "LOW", durationSec);

  if (_ctx.pinManager != nullptr) {
    const uint32_t nowMs = static_cast<uint32_t>(millis());
    if (durationSec >= 2 && !_ctx.pinManager->getIsHandledByPin(sourcePin)) {
      static const uint8_t HOLD_BRACKET_LUT[11] = {0, 0, 3, 3, 5, 5, 5, 10, 10, 10, 10};
      const int8_t bracket = static_cast<int8_t>((durationSec < 11) ? HOLD_BRACKET_LUT[durationSec] : 10);
      _ctx.pinManager->recordInputEvent(sourcePin, !newState, bracket, nowMs);
    }

    const RuleAction* activeStartActs = rule.active ? (newState ? rule.highActions : rule.lowActions) : nullptr;
    const int activeStartCnt = rule.active ? (newState ? rule.highActionCount : rule.lowActionCount) : 0;
    if (!uniuno::rules::DoubleClickEvaluator::hasDoubleClickAction(activeStartActs, activeStartCnt)) {
      _ctx.pinManager->recordInputEvent(sourcePin, newState, 0, nowMs);
      _ctx.pinManager->recordPassiveQuickInput(sourcePin, newState, durationSec, nowMs);
    }
  }

  if (!rule.active) return;

  // Only route the selected state branch to Cloudflare when it contains worker-only actions.
  const RuleAction* workerActions = newState ? rule.highActions : rule.lowActions;
  const int workerActionCount = newState ? rule.highActionCount : rule.lowActionCount;
  if (_ctx.eventBus != nullptr && _ctx.pinManager != nullptr) {
    CloudRuleEventRequestEvent workerEvent{sourcePin, newState};
    int safeCount = workerActionCount;
    if (safeCount < 0) {
      safeCount = 0;
    } else if (safeCount > MAX_RULE_ACTIONS_PER_SIDE) {
      safeCount = MAX_RULE_ACTIONS_PER_SIDE;
    }
    for (int i = 0; i < safeCount && workerEvent.workerActionCount < MAX_RULE_ACTIONS_PER_SIDE; ++i) {
      const RuleAction& action = workerActions[i];
      if (!action.workerOnly) continue;
      CloudRuleActionResult& result = workerEvent.workerActions[workerEvent.workerActionCount++];
      result.index = action.actionIndex;
      result.hasLocalConditions = action.conditionCount > 0;
      const bool conditionsPassed = uniuno::rules::ConditionEvaluator::evaluateAll(
          action.conditions, action.conditionCount, action.conditionLogic, _ctx.pinManager);
      // For AND guards, a failed local condition makes the whole rule impossible;
      // for OR guards, the Worker may still satisfy the remote time condition.
      if (!conditionsPassed &&
          !(action.workerHasTimeCondition && action.conditionLogic == COND_LOGIC_OR)) {
        --workerEvent.workerActionCount;
        continue;
      }
      result.conditionsPassed = conditionsPassed;
    }
    if (workerEvent.workerActionCount > 0) _ctx.eventBus->dispatch(workerEvent);
  }

  // Evaluate local actions independently; ActionExecutor excludes worker-only entries.
  if (rule.active && _ctx.pinManager != nullptr) {
    uniuno::rules::HoldTimeEvaluator holdEval(_ctx);
    uniuno::rules::DoubleClickEvaluator dcEval(_ctx);

    // Cancel any pending discrete hold and periodic hold-repeat timers for this pin
    cancelActiveHoldTimers(sourcePin);

    // Symmetrically determine released vs starting action groups
    const bool releasedState = !newState;
    const RuleAction* releaseActions = newState ? rule.lowActions : rule.highActions;
    const int releaseCount = newState ? rule.lowActionCount : rule.highActionCount;

    const RuleAction* startActions = newState ? rule.highActions : rule.lowActions;
    const int startCount = newState ? rule.highActionCount : rule.lowActionCount;

    // A. Process release of the previous state (unless already executed by hold timer or double-click)
    if (!_ctx.pinManager->getIsHandledByPin(sourcePin)) {
      const bool consumedByDoubleClickWindow =
          dcEval.onStateRelease(sourcePin, releasedState, durationSec, releaseActions, releaseCount);
      if (!consumedByDoubleClickWindow) {
        holdEval.processRelease(releaseActions, releaseCount, durationSec, sourcePin);
      }
    }
    _ctx.pinManager->setIsHandledByPin(sourcePin, false);

    // B. Check if entering `newState` completes a Double Click
    if (dcEval.onStateStart(sourcePin, newState, startActions, startCount)) {
      return;
    }

    const bool deferSingleClick = uniuno::rules::DoubleClickEvaluator::hasDoubleClickAction(startActions, startCount);

    // C. Process starting actions for the new state (supports immediate, discrete holds, and periodic hold-repeat)
    if (startCount > 0) {
      const int safeStartCount = (startCount <= MAX_RULE_ACTIONS_PER_SIDE) ? startCount : MAX_RULE_ACTIONS_PER_SIDE;
      int maxPositiveHold = 0;
      int maxPositiveIdx = -1;
      bool hasHoldRepeat = false;

      for (int i = 0; i < safeStartCount; ++i) {
        if (startActions[i].workerOnly) continue;
        const int h = startActions[i].requiredHoldTime;
        if (h > maxPositiveHold) {
          maxPositiveHold = h;
          maxPositiveIdx = i;
        } else if (isHoldRepeatTrigger(h)) {
          hasHoldRepeat = true;
        }
      }

      if (!deferSingleClick) {
        const bool executedImmediate =
            uniuno::rules::ActionExecutor::executeMatchingHold(startActions, startCount, 0, sourcePin, _ctx);
        if (executedImmediate && maxPositiveHold == 0) {
          _ctx.pinManager->setIsHandledByPin(sourcePin, true);
        }
      }

      // Schedule hold timer for the largest configured discrete hold duration so it fires
      // as soon as that maximum duration elapses without waiting for release, while shorter
      // holds remain evaluable on earlier release and hold-repeat runs independently until release.
      if (maxPositiveHold > 0 && maxPositiveIdx >= 0 && _ctx.appTimer != nullptr) {
        _ctx.pinManager->setPendingHoldAction(sourcePin, startActions[maxPositiveIdx]);
        uniuno::TimerHandle tid = _ctx.appTimer->setTimeout(
            [this, sourcePin, newState, maxPositiveHold] {
              if (_ctx.pinManager != nullptr) {
                _ctx.pinManager->setHoldTimerIdByPin(sourcePin, uniuno::TimerHandle());
                _ctx.pinManager->setClickCountByPin(sourcePin, 0);
                _ctx.pinManager->recordInputEvent(sourcePin, newState, static_cast<int8_t>(maxPositiveHold),
                                                  static_cast<uint32_t>(millis()));
                const RuleConfig* liveRule = _ctx.pinManager->getRuleByPinPtr(sourcePin);
                if (liveRule != nullptr && liveRule->active) {
                  const RuleAction* liveActs = newState ? liveRule->highActions : liveRule->lowActions;
                  const int liveCount = newState ? liveRule->highActionCount : liveRule->lowActionCount;
                  uniuno::rules::ActionExecutor::executeMatchingHold(liveActs, liveCount, maxPositiveHold, sourcePin,
                                                                     _ctx);
                }
                _ctx.pinManager->setIsHandledByPin(sourcePin, true);
              }
            },
            static_cast<uint32_t>(maxPositiveHold) * 1000UL);
        _ctx.pinManager->setHoldTimerIdByPin(sourcePin, tid);
      }

      if (hasHoldRepeat && _ctx.appTimer != nullptr) {
        armHoldRepeatScheduler(sourcePin, newState, startActions, safeStartCount);
      }
    }
  }
}

/**
 * @brief Handle analog_input value readings and evaluate all independent multi-range rules [min..max].
 */
HOT_PATH void RuleEngine::handleAnalogInput(const AnalogInputChange& change, const RuleConfig& rule) {
  if (rule.active && rule.analogRangeCount > 0 && _ctx.pinManager != nullptr) {
    uniuno::rules::AnalogRangeEvaluator rangeEval(_ctx);
    rangeEval.evaluate(change.pin, change.value, change.resolution, rule);
  }
}
