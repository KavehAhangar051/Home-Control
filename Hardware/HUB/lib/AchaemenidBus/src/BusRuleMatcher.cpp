#include "BusRuleMatcher.h"
#include "BusEngine.h"
#include <AppEvents.h>
#include <Optimization/CompilerTraits.h>
#include <Utilities/logging.h>
#include <cstring>
#include <evaluators/ConditionEvaluator.h>

namespace uniuno {
namespace bus {

namespace {

bool containsBytes(const uint8_t* haystack, size_t hayLen, const uint8_t* needle, size_t needleLen) noexcept {
  if (needleLen == 0U || needleLen > hayLen) {
    return false;
  }
  const uint8_t first = needle[0];
  const size_t limit = hayLen - needleLen;
  for (size_t i = 0U; i <= limit; ++i) {
    if (haystack[i] == first && std::memcmp(haystack + i, needle, needleLen) == 0) {
      return true;
    }
  }
  return false;
}

} // namespace

HOT_PATH bool BusRuleMatcher::matchFrame(uint32_t busRxMask, const BusCodeMeta* codes,
                                         const BusPayloadArena<ACHAEMENID_BUS_ARENA_BYTES>& arena, const uint8_t* frame,
                                         uint16_t len, uint8_t& outCodeId) {
  if (UNLIKELY(busRxMask == 0U || codes == nullptr || frame == nullptr || len == 0U)) {
    return false;
  }

  const uint8_t first = frame[0];
  const uint8_t last = frame[len - 1U];
  bool hashComputed = false;
  uint16_t frameHash = 0U;

  uint32_t mask = busRxMask;
  while (mask != 0U) {
    const unsigned idx = static_cast<unsigned>(__builtin_ctz(mask));
    mask &= (mask - 1U);

    const BusCodeMeta& code = codes[idx];
    if (UNLIKELY(!code.enabled() || code.length == 0U)) {
      continue;
    }

    const BusMatchMode mode = code.matchMode();
    if (mode == BusMatchMode::Exact) {
      if (code.length != len || code.firstByte != first || code.lastByte != last) {
        continue;
      }
      if (!hashComputed) {
        frameHash = fnv1a16(frame, len);
        hashComputed = true;
      }
      if (code.hash16 != frameHash) {
        continue;
      }
      const uint8_t* expected = arena.slice(code.arenaOffset, code.length);
      if (expected != nullptr && std::memcmp(frame, expected, len) == 0) {
        outCodeId = code.codeId;
        return true;
      }
      continue;
    }

    if (mode == BusMatchMode::Prefix) {
      if (len < code.length || code.firstByte != first) {
        continue;
      }
      const uint8_t* expected = arena.slice(code.arenaOffset, code.length);
      if (expected != nullptr && std::memcmp(frame, expected, code.length) == 0) {
        outCodeId = code.codeId;
        return true;
      }
      continue;
    }

    // Contains mode
    if (len < code.length) {
      continue;
    }
    const uint8_t* expected = arena.slice(code.arenaOffset, code.length);
    if (expected != nullptr && containsBytes(frame, len, expected, code.length)) {
      outCodeId = code.codeId;
      return true;
    }
  }

  return false;
}

void BusRuleMatcher::executeRuleAction(const BusRuleEntry& rule, const BusRuntimeContext& ctx) {
  if (rule.actionKind == BusRuleActionKind::BusSendCode) {
    if (ctx.engine != nullptr) {
      ctx.engine->enqueueSendCode(rule.targetId, static_cast<uint8_t>(rule.actionParam & 0xFF));
    }
    return;
  }

  if (UNLIKELY(ctx.pinManager == nullptr)) {
    return;
  }
  const int pin = static_cast<int>(rule.targetId);

  bool applied = false;
  if (rule.actionKind == BusRuleActionKind::GpioAnalog) {
    if (rule.actionParam >= 0 && ctx.pinManager->isAnalogOutputPin(pin)) {
      applied = ctx.pinManager->setPinAnalogValue(pin, static_cast<uint16_t>(rule.actionParam));
    }
  } else {
    // GpioDigital: 0=OFF, 1=ON, 2=TOGGLE
    const bool nextState = (rule.actionParam == 2) ? !ctx.pinManager->getPinState(pin) : (rule.actionParam != 0);
    applied = ctx.pinManager->setPinState(pin, nextState);
  }

  if (applied && ctx.eventBus != nullptr) {
    PinStateChangedEvent changed{pin,
                                 ctx.pinManager->getPinState(pin),
                                 true,
                                 PinStateChangeOrigin::Automation,
                                 ctx.pinManager->getPinAnalogValue(pin),
                                 ctx.pinManager->getPinPwmResolution(pin)};
    ctx.eventBus->dispatch(changed);
  }
}

HOT_PATH void BusRuleMatcher::dispatchMatchedCode(uint8_t busId, uint8_t codeId, const BusRuleEntry* rules,
                                                  size_t ruleCount, const BusRuntimeContext& ctx) {
  if (UNLIKELY(rules == nullptr)) {
    return;
  }

  for (size_t i = 0U; i < ruleCount; ++i) {
    const BusRuleEntry& rule = rules[i];
    if (!rule.enabled() || rule.busId != busId || rule.codeId != codeId) {
      continue;
    }

    if (rule.conditionCount > 0U &&
        !rules::ConditionEvaluator::evaluateAll(rule.conditions, rule.conditionCount, rule.conditionLogic,
                                                ctx.pinManager)) {
      continue;
    }

    if (rule.delaySec > 0U && ctx.appTimer != nullptr) {
      const BusRuleEntry deferred = rule;
      ctx.appTimer->setTimeout([deferred, ctx]() { executeRuleAction(deferred, ctx); },
                               static_cast<unsigned long>(rule.delaySec) * 1000UL);
    } else {
      executeRuleAction(rule, ctx);
    }
  }
}

} // namespace bus
} // namespace uniuno

