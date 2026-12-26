/**
 * @file BusRuleMatcher.h
 * @brief Fast bitmask-filtered RX frame matcher and condition-guarded rule executor for BusEngine.
 *
 * Reuses ConditionEvaluator::evaluateAll from AchaemenidRuleEngine so bus input triggers share
 * identical guard-condition semantics with GPIO and analog segments without bloating RuleAction.
 */

#ifndef ACHAEMENID_BUS_RULE_MATCHER_H
#define ACHAEMENID_BUS_RULE_MATCHER_H

#include "BusPayloadArena.h"
#include "BusTypes.h"
#include <Events/IEventDispatcher.h>
#include <PinManager.h>
#include <Timer/Timer.h>

namespace uniuno {
namespace bus {

class BusEngine;

struct BusRuntimeContext {
  PinManager* pinManager = nullptr;
  Timer* appTimer = nullptr;
  IEventDispatcher* eventBus = nullptr;
  BusEngine* engine = nullptr;
};

class BusRuleMatcher {
public:
  /**
   * @brief Matches an incoming frame against only the RX codes bound in `busRxMask`.
   *        Uses length + first/last byte + 16-bit FNV-1a pre-filtering before memcmp.
   */
  HOT_PATH static bool matchFrame(uint32_t busRxMask, const BusCodeMeta* codes,
                                  const BusPayloadArena<ACHAEMENID_BUS_ARENA_BYTES>& arena, const uint8_t* frame,
                                  uint16_t len, uint8_t& outCodeId);

  /**
   * @brief Evaluates all BusRuleEntry slots bound to (busId, codeId) whose guard conditions pass,
   *        executing immediate or timer-deferred digital/analog/bus-TX actions.
   */
  HOT_PATH static void dispatchMatchedCode(uint8_t busId, uint8_t codeId, const BusRuleEntry* rules, size_t ruleCount,
                                           const BusRuntimeContext& ctx);

private:
  static void executeRuleAction(const BusRuleEntry& rule, const BusRuntimeContext& ctx);
};

} // namespace bus
} // namespace uniuno

#endif // ACHAEMENID_BUS_RULE_MATCHER_H

