#ifndef RULE_ENGINE_H
#define RULE_ENGINE_H

#include <AchaemenidMQTT.h>
#include <Core/Async/Executor.h>
#include <Events/IEventDispatcher.h>
#include <Optimization/CompilerTraits.h>
#include <PinManager.h>
#include <Timer/Timer.h>
#include "cache/CompiledRuleCache.h"

struct RuleContext {
  uniuno::AchaemenidMQTT* mqttClient;
  uniuno::Timer* appTimer;
  uniuno::Executor* executor;
  uniuno::IEventDispatcher* eventBus;
  PinManager* pinManager;
  bool* isDashboardOnline;
};

/**
 * @brief Evaluates digital input pin transitions and analog range readings, executing configured Rule Actions.
 *
 * Threading model:
 *   - handleInput() / handleAnalogInput() MUST be called only from the Arduino main loop (Core 1).
 *   - Timer callbacks scheduled via appTimer run on Core 1 via the main-loop dispatcher.
 *   - RuleContext dependencies (PinManager, EventDispatcher, etc.) must outlive the
 *     RuleEngine instance. No ownership is transferred.
 *   - RuleEngine methods are NOT reentrant.
 */
class RuleEngine {
public:
  explicit RuleEngine(const RuleContext& ctx);

  HOT_PATH void handleInput(int sourcePin, bool newState, unsigned long durationSec, const RuleConfig& rule);
  HOT_PATH void handleAnalogInput(const AnalogInputChange& change, const RuleConfig& rule);

  void invalidatePinCache(int pin) { _cache.invalidatePin(pin); }
  void invalidateAllCaches() { _cache.invalidateAll(); }

private:
  void executeAction(const RuleAction& act, int sourcePin);
  void cancelActiveHoldTimers(int sourcePin);
  void armHoldRepeatScheduler(int sourcePin, bool polarity, const RuleAction* startActions, uint16_t repeatMask,
                              uint32_t nowMs);
  void handleHoldRepeatTick(int sourcePin, bool expectedPolarity);
  void handleMaxHoldTimerFired(int sourcePin, bool expectedPolarity, int16_t maxHoldSec);

  RuleContext _ctx;
  uniuno::rules::CompiledRuleCache _cache;
};

#endif // RULE_ENGINE_H
