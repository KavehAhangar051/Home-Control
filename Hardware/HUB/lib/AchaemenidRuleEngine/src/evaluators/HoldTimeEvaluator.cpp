#include "HoldTimeEvaluator.h"
#include "../strategies/ActionStrategies.h"
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaRuleAsm.h>

namespace uniuno {
namespace rules {

HoldTimeEvaluator::HoldTimeEvaluator(RuleContext& ctx) : _ctx(ctx) {}

void HoldTimeEvaluator::executeAction(const RuleAction& act, int sourcePin) {
  ActionExecutor::execute(act, sourcePin, _ctx);
}

HOT_PATH void HoldTimeEvaluator::processRelease(const RuleAction* actions, int count, unsigned long durationSec,
                                                int sourcePin) {
  if (UNLIKELY(actions == nullptr || count <= 0)) return;

  const int8_t durationBracket = uniuno::xtensa_asm::asm_hold_bracket(durationSec);
  if (durationBracket > 0) {
    ActionExecutor::executeMatchingHold(actions, count, static_cast<int>(durationBracket), sourcePin, _ctx);
  }
}

HOT_PATH void HoldTimeEvaluator::processRelease(const RuleAction* actions, const CompiledDigitalSidePlan& plan,
                                                unsigned long durationSec, int sourcePin) {
  if (UNLIKELY(actions == nullptr || plan.safeCount == 0U)) return;

  const int8_t durationBracket = uniuno::xtensa_asm::asm_hold_bracket(durationSec);
  if (durationBracket > 0) {
    uint16_t uncondMask = 0U;
    uint16_t condMask = 0U;
    if (LIKELY(plan.getMasksForHoldTime(static_cast<int>(durationBracket), uncondMask, condMask))) {
      if ((uncondMask | condMask) != 0U) {
        ActionExecutor::executeFromMasks(actions, uncondMask, condMask, sourcePin, _ctx);
      }
    } else {
      ActionExecutor::executeMatchingHold(actions, static_cast<int>(plan.safeCount), static_cast<int>(durationBracket),
                                          sourcePin, _ctx);
    }
  }
}

} // namespace rules
} // namespace uniuno
