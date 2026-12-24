#include "DoubleClickEvaluator.h"
#include "../strategies/ActionStrategies.h"
#include <Optimization/XtensaRuleAsm.h>
#include <Utilities/logging.h>

namespace uniuno {
namespace rules {

DoubleClickEvaluator::DoubleClickEvaluator(RuleContext& ctx) : _ctx(ctx) {}

bool DoubleClickEvaluator::hasDoubleClickAction(const RuleAction* actions, int count) {
  if (actions == nullptr || count <= 0) return false;
  const int safeCount = (count <= MAX_RULE_ACTIONS_PER_SIDE) ? count : MAX_RULE_ACTIONS_PER_SIDE;
  for (int i = 0; i < safeCount; ++i) {
    if (!actions[i].workerOnly && actions[i].requiredHoldTime == RULE_TRIGGER_DOUBLE_CLICK) {
      return true;
    }
  }
  return false;
}

HOT_PATH bool DoubleClickEvaluator::onStateStartWithMask(int sourcePin, bool newState, const RuleAction* startActions,
                                                         uint16_t doubleClickMask, uint32_t nowMs) {
  if (LIKELY(doubleClickMask == 0U) || UNLIKELY(_ctx.pinManager == nullptr || startActions == nullptr)) {
    return false;
  }

  // Cancel any active inter-click expiry / deferred single-click timer
  if (LIKELY(_ctx.appTimer != nullptr)) {
    uniuno::TimerHandle existingDcTimer = _ctx.pinManager->getDoubleClickTimerIdByPin(sourcePin);
    if (existingDcTimer.isActive()) {
      existingDcTimer.cancel();
      _ctx.pinManager->setDoubleClickTimerIdByPin(sourcePin, uniuno::TimerHandle());
    }
  }

  const uint8_t prevClicks = _ctx.pinManager->getClickCountByPin(sourcePin);
  const bool prevPol = _ctx.pinManager->getClickPolarityByPin(sourcePin);
  const uint32_t lastClickMs = static_cast<uint32_t>(_ctx.pinManager->getLastClickTimeByPin(sourcePin));

  if (prevClicks == 1U && prevPol == newState &&
      static_cast<uint32_t>(nowMs - lastClickMs) <= DEFAULT_DOUBLE_CLICK_WINDOW_MS) {
    // Second tap within 400ms window -> DOUBLE CLICK DETECTED!
    _ctx.pinManager->setClickCountByPin(sourcePin, 0U);
    _ctx.pinManager->setLastClickTimeByPin(sourcePin, 0UL);
    _ctx.pinManager->setIsHandledByPin(sourcePin, true);
    _ctx.pinManager->recordInputEvent(sourcePin, newState, RULE_TRIGGER_DOUBLE_CLICK, nowMs);

    INFOF(FMT_COMPILE("[Rule] DOUBLE CLICK detected on GPIO{:d} ({})"), sourcePin, newState ? "HIGH" : "LOW");

    uint16_t uncondMask = 0U;
    uint16_t condMask = 0U;
    uint16_t dcMask = doubleClickMask;
    while (dcMask != 0U) {
      const uint8_t idx = uniuno::xtensa_asm::asm_pop_lsb16(dcMask);
      const uint16_t bit = static_cast<uint16_t>(1U << idx);
      if (startActions[idx].conditionCount == 0U) {
        uncondMask |= bit;
      } else {
        condMask |= bit;
      }
    }
    ActionExecutor::executeFromMasks(startActions, uncondMask, condMask, sourcePin, _ctx);
    return true;
  }

  // First tap: arm click tracking for this polarity (window timer starts upon quick release)
  _ctx.pinManager->setClickCountByPin(sourcePin, 1U);
  _ctx.pinManager->setClickPolarityByPin(sourcePin, newState);
  _ctx.pinManager->setLastClickTimeByPin(sourcePin, static_cast<unsigned long>(nowMs));
  return false;
}

HOT_PATH bool DoubleClickEvaluator::onStateStart(int sourcePin, bool newState, const RuleAction* startActions,
                                                 int startCount) {
  if (_ctx.pinManager == nullptr || startActions == nullptr || startCount <= 0) {
    return false;
  }
  const int safeCount = (startCount <= MAX_RULE_ACTIONS_PER_SIDE) ? startCount : MAX_RULE_ACTIONS_PER_SIDE;
  uint16_t dcMask = 0U;
  for (int i = 0; i < safeCount; ++i) {
    if (!startActions[i].workerOnly && startActions[i].requiredHoldTime == RULE_TRIGGER_DOUBLE_CLICK) {
      dcMask |= static_cast<uint16_t>(1U << i);
    }
  }
  if (dcMask == 0U) return false;
  return onStateStartWithMask(sourcePin, newState, startActions, dcMask, static_cast<uint32_t>(millis()));
}

HOT_PATH bool DoubleClickEvaluator::onStateReleaseFast(int sourcePin, bool releasedState, unsigned long durationSec,
                                                       bool hasDoubleClick, uint32_t nowMs) {
  if (LIKELY(!hasDoubleClick) || UNLIKELY(_ctx.pinManager == nullptr)) {
    return false;
  }

  // If held >= 2 seconds, this is a long press (not a click) -> cancel double-click tracking
  if (durationSec >= 2UL) {
    if (_ctx.appTimer != nullptr) {
      uniuno::TimerHandle existing = _ctx.pinManager->getDoubleClickTimerIdByPin(sourcePin);
      if (existing.isActive()) {
        existing.cancel();
        _ctx.pinManager->setDoubleClickTimerIdByPin(sourcePin, uniuno::TimerHandle());
      }
    }
    _ctx.pinManager->setClickCountByPin(sourcePin, 0U);
    return false;
  }

  const uint8_t clicks = _ctx.pinManager->getClickCountByPin(sourcePin);
  const bool pol = _ctx.pinManager->getClickPolarityByPin(sourcePin);
  if (clicks != 1U || pol != releasedState) {
    return false;
  }

  // Start the 400ms inter-click window from the release timestamp of Click #1
  _ctx.pinManager->setLastClickTimeByPin(sourcePin, static_cast<unsigned long>(nowMs));

  if (LIKELY(_ctx.appTimer != nullptr)) {
    uniuno::TimerHandle existing = _ctx.pinManager->getDoubleClickTimerIdByPin(sourcePin);
    if (existing.isActive()) {
      existing.cancel();
      _ctx.pinManager->setDoubleClickTimerIdByPin(sourcePin, uniuno::TimerHandle());
    }

    RuleContext ctxCopy = _ctx;
    const uint16_t packedPinPol = static_cast<uint16_t>(
        (static_cast<uint16_t>(static_cast<uint8_t>(sourcePin)) & 0xFFU) | (releasedState ? 0x100U : 0x000U));
    uniuno::TimerHandle dcTimer = _ctx.appTimer->setTimeout(
        [ctxCopy, packedPinPol]() mutable {
          if (UNLIKELY(ctxCopy.pinManager == nullptr)) return;
          const int pin = static_cast<int>(static_cast<uint8_t>(packedPinPol & 0xFFU));
          const bool relState = (packedPinPol & 0x100U) != 0U;
          ctxCopy.pinManager->setDoubleClickTimerIdByPin(pin, uniuno::TimerHandle());
          ctxCopy.pinManager->setClickCountByPin(pin, 0U);
          ctxCopy.pinManager->recordInputEvent(pin, relState, 0, static_cast<uint32_t>(millis()));

          // Execute deferred single-click (requiredHoldTime == 0) actions if still configured
          const RuleConfig* liveRule = ctxCopy.pinManager->getRuleByPinPtr(pin);
          if (liveRule == nullptr || !liveRule->active) return;
          const RuleAction* acts = relState ? liveRule->highActions : liveRule->lowActions;
          const int cnt = relState ? liveRule->highActionCount : liveRule->lowActionCount;
          ActionExecutor::executeMatchingHold(acts, cnt, 0, pin, ctxCopy);
        },
        DEFAULT_DOUBLE_CLICK_WINDOW_MS);
    _ctx.pinManager->setDoubleClickTimerIdByPin(sourcePin, dcTimer);
  }

  return true;
}

HOT_PATH bool DoubleClickEvaluator::onStateRelease(int sourcePin, bool releasedState, unsigned long durationSec,
                                                   const RuleAction* releaseActions, int releaseCount) {
  if (_ctx.pinManager == nullptr || !hasDoubleClickAction(releaseActions, releaseCount)) {
    return false;
  }
  return onStateReleaseFast(sourcePin, releasedState, durationSec, true, static_cast<uint32_t>(millis()));
}

} // namespace rules
} // namespace uniuno
