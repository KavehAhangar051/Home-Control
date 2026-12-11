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

    // Cancel any pending hold timer for this pin
    if (_ctx.appTimer != nullptr) {
      uniuno::TimerHandle existingHoldTimer = _ctx.pinManager->getHoldTimerIdByPin(sourcePin);
      if (existingHoldTimer.isActive()) {
        existingHoldTimer.cancel();
        _ctx.pinManager->setHoldTimerIdByPin(sourcePin, uniuno::TimerHandle());
      }
    }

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

    // C. Process starting actions for the new state (supports multiple conditional actions per hold time)
    if (startCount > 0) {
      bool hasPositiveHold = false;
      bool hasMultiplePositiveHolds = false;
      int singlePositiveHold = 0;
      bool has10s = false;
      int first10sIdx = -1;
      int firstPositiveIdx = -1;

      for (int i = 0; i < startCount; ++i) {
        const int h = startActions[i].requiredHoldTime;
        if (h > 0) {
          if (!hasPositiveHold) {
            hasPositiveHold = true;
            singlePositiveHold = h;
            firstPositiveIdx = i;
          } else if (h != singlePositiveHold) {
            hasMultiplePositiveHolds = true;
          }
          if (h == 10 && !has10s) {
            has10s = true;
            first10sIdx = i;
          }
        }
      }

      if (!deferSingleClick) {
        const bool executedImmediate =
            uniuno::rules::ActionExecutor::executeMatchingHold(startActions, startCount, 0, sourcePin, _ctx);
        if (executedImmediate && !hasPositiveHold) {
          _ctx.pinManager->setIsHandledByPin(sourcePin, true);
        }
      }

      // Schedule hold timer for 10s (max bracket) or when only a single hold duration exists
      const int timerHoldSec = has10s ? 10 : (!hasMultiplePositiveHolds ? singlePositiveHold : 0);
      const int pendingIdx = has10s ? first10sIdx : firstPositiveIdx;
      if (timerHoldSec > 0 && pendingIdx >= 0 && _ctx.appTimer != nullptr) {
        _ctx.pinManager->setPendingHoldAction(sourcePin, startActions[pendingIdx]);
        uniuno::TimerHandle tid = _ctx.appTimer->setTimeout(
            [this, sourcePin, newState, timerHoldSec] {
              if (_ctx.pinManager != nullptr) {
                _ctx.pinManager->setHoldTimerIdByPin(sourcePin, uniuno::TimerHandle());
                _ctx.pinManager->setClickCountByPin(sourcePin, 0);
                _ctx.pinManager->recordInputEvent(sourcePin, newState, static_cast<int8_t>(timerHoldSec),
                                                  static_cast<uint32_t>(millis()));
                const RuleConfig* liveRule = _ctx.pinManager->getRuleByPinPtr(sourcePin);
                if (liveRule != nullptr && liveRule->active) {
                  const RuleAction* liveActs = newState ? liveRule->highActions : liveRule->lowActions;
                  const int liveCount = newState ? liveRule->highActionCount : liveRule->lowActionCount;
                  uniuno::rules::ActionExecutor::executeMatchingHold(liveActs, liveCount, timerHoldSec, sourcePin,
                                                                     _ctx);
                }
                _ctx.pinManager->setIsHandledByPin(sourcePin, true);
              }
            },
            static_cast<uint32_t>(timerHoldSec) * 1000UL);
        _ctx.pinManager->setHoldTimerIdByPin(sourcePin, tid);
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
