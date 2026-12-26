#ifndef ACTION_STRATEGIES_H
#define ACTION_STRATEGIES_H

#include "../RuleEngine.h"
#include <AchaemenidConfigProtocol.h>
#include <Optimization/CompilerTraits.h>

namespace uniuno {
namespace rules {

/**
 * @brief High-performance dispatcher for Rule Actions.
 * Direct dispatch without virtual table overhead, using division-free Xtensa arithmetic
 * and bitmask-driven O(popcount) batch execution.
 */
class ActionExecutor {
public:
  HOT_PATH static void execute(const RuleAction& act, int sourcePin, RuleContext& ctx);
  HOT_PATH static void executeUnchecked(const RuleAction& act, int sourcePin, RuleContext& ctx);
  HOT_PATH static void executeUnchecked(const AnalogRangeAction& act, int sourcePin, RuleContext& ctx);
  HOT_PATH static bool executeFromMasks(const RuleAction* actions, uint16_t uncondMask, uint16_t condMask,
                                        int sourcePin, RuleContext& ctx);
  HOT_PATH static bool executeMatchingHold(const RuleAction* actions, int count, int matchHoldTime, int sourcePin,
                                           RuleContext& ctx);
  HOT_PATH static void applyProportionalAnalog(int targetPin, uint16_t targetDuty, RuleContext& ctx);
};

} // namespace rules
} // namespace uniuno

#endif // ACTION_STRATEGIES_H
