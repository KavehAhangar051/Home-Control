#include "ConfigApplier.h"
#include <AchaemenidConfigProtocol.h>
#include <AuxNodeManager.h>
#include <HwModuleManager.h>
#include <Utilities/logging.h>
#include <cstring>

namespace ConfigApplier {
namespace {

struct SegmentReconcileContext {
  PinManager* pinManager;
  AuxNodeManager* auxNodeManager;
  HwModuleManager* hwModuleManager;
  uint64_t initialMask;
  uint64_t matchedMask;
  int changedCount;
};

bool sameCondition(const RuleCondition& a, const RuleCondition& b) {
  return a.value == b.value && a.maxValue == b.maxValue && a.sourcePin == b.sourcePin && a.op == b.op;
}

bool sameEffect(const RuleEffectConfig& a, const RuleEffectConfig& b) {
  return a.intervalMs == b.intervalMs && a.repeatCount == b.repeatCount && a.minPercent == b.minPercent &&
         a.maxPercent == b.maxPercent && a.flags == b.flags;
}

bool sameRuleAction(const RuleAction& a, const RuleAction& b) {
  if (a.targetValue != b.targetValue || a.requiredHoldTime != b.requiredHoldTime || a.targetPin != b.targetPin ||
      a.delay != b.delay || a.actionType != b.actionType || a.conditionCount != b.conditionCount ||
      a.conditionLogic != b.conditionLogic || a.analogMode != b.analogMode || a.stepUnit != b.stepUnit ||
      a.actionState != b.actionState || a.powerToggle != b.powerToggle || a.workerOnly != b.workerOnly ||
      a.workerHasTimeCondition != b.workerHasTimeCondition || a.actionIndex != b.actionIndex ||
      a.periodicIntervalSec != b.periodicIntervalSec || a.periodicDurationSec != b.periodicDurationSec ||
      !sameEffect(a.effect, b.effect)) {
    return false;
  }

  const uint8_t count = a.conditionCount <= MAX_RULE_CONDITIONS_PER_ACTION
                            ? a.conditionCount
                            : MAX_RULE_CONDITIONS_PER_ACTION;
  for (uint8_t i = 0; i < count; ++i) {
    if (!sameCondition(a.conditions[i], b.conditions[i])) return false;
  }
  return true;
}

bool sameAnalogRangeAction(const AnalogRangeAction& a, const AnalogRangeAction& b) {
  return a.targetValue == b.targetValue && a.targetPin == b.targetPin && a.delay == b.delay &&
         a.actionType == b.actionType && a.analogMode == b.analogMode && a.stepUnit == b.stepUnit &&
         a.actionState == b.actionState && a.powerToggle == b.powerToggle &&
         a.periodicIntervalSec == b.periodicIntervalSec && a.periodicDurationSec == b.periodicDurationSec &&
         sameEffect(a.effect, b.effect);
}

bool sameAnalogRangeRule(const AnalogRangeRule& a, const AnalogRangeRule& b) {
  if (a.minValue != b.minValue || a.maxValue != b.maxValue || a.hysteresis != b.hysteresis ||
      a.enterActionCount != b.enterActionCount || a.exitActionCount != b.exitActionCount ||
      a.proportionalActionCount != b.proportionalActionCount || a.conditionCount != b.conditionCount ||
      a.conditionLogic != b.conditionLogic || a.enabled != b.enabled || a.triggerOnBoot != b.triggerOnBoot) {
    return false;
  }

  const uint8_t conditionCount = a.conditionCount <= MAX_RULE_CONDITIONS_PER_ACTION
                                     ? a.conditionCount
                                     : MAX_RULE_CONDITIONS_PER_ACTION;
  for (uint8_t i = 0; i < conditionCount; ++i) {
    if (!sameCondition(a.conditions[i], b.conditions[i])) return false;
  }

  const uint8_t enterCount = a.enterActionCount <= MAX_ANALOG_RANGE_ACTIONS_PER_EDGE
                                 ? a.enterActionCount
                                 : MAX_ANALOG_RANGE_ACTIONS_PER_EDGE;
  for (uint8_t i = 0; i < enterCount; ++i) {
    if (!sameAnalogRangeAction(a.onEnterActions[i], b.onEnterActions[i])) return false;
  }

  const uint8_t exitCount = a.exitActionCount <= MAX_ANALOG_RANGE_ACTIONS_PER_EDGE
                                ? a.exitActionCount
                                : MAX_ANALOG_RANGE_ACTIONS_PER_EDGE;
  for (uint8_t i = 0; i < exitCount; ++i) {
    if (!sameAnalogRangeAction(a.onExitActions[i], b.onExitActions[i])) return false;
  }

  const uint8_t proportionalCount = a.proportionalActionCount <= MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS
                                        ? a.proportionalActionCount
                                        : MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS;
  for (uint8_t i = 0; i < proportionalCount; ++i) {
    const AnalogRangeProportionalAction& left = a.proportionalActions[i];
    const AnalogRangeProportionalAction& right = b.proportionalActions[i];
    if (left.outMin != right.outMin || left.outMax != right.outMax || left.targetPin != right.targetPin ||
        left.unit != right.unit) {
      return false;
    }
  }
  return true;
}

bool sameRuleConfig(const RuleConfig& a, const RuleConfig& b) {
  if (a.highActionCount != b.highActionCount || a.lowActionCount != b.lowActionCount ||
      a.analogRangeCount != b.analogRangeCount || a.workerRangeEnterMask != b.workerRangeEnterMask ||
      a.workerRangeExitMask != b.workerRangeExitMask || a.workerRangeGuardMask != b.workerRangeGuardMask ||
      a.active != b.active || a.workerHigh != b.workerHigh || a.workerLow != b.workerLow) {
    return false;
  }

  const int highCount = a.highActionCount >= 0 && a.highActionCount <= MAX_RULE_ACTIONS_PER_SIDE
                            ? a.highActionCount
                            : MAX_RULE_ACTIONS_PER_SIDE;
  for (int i = 0; i < highCount; ++i) {
    if (!sameRuleAction(a.highActions[i], b.highActions[i])) return false;
  }

  const int lowCount = a.lowActionCount >= 0 && a.lowActionCount <= MAX_RULE_ACTIONS_PER_SIDE
                           ? a.lowActionCount
                           : MAX_RULE_ACTIONS_PER_SIDE;
  for (int i = 0; i < lowCount; ++i) {
    if (!sameRuleAction(a.lowActions[i], b.lowActions[i])) return false;
  }

  const uint8_t rangeCount =
      a.analogRangeCount <= MAX_ANALOG_RANGE_RULES ? a.analogRangeCount : MAX_ANALOG_RANGE_RULES;
  for (uint8_t i = 0; i < rangeCount; ++i) {
    if (!sameAnalogRangeRule(a.analogRanges[i], b.analogRanges[i])) return false;
  }
  return true;
}

// Runtime output values are intentionally excluded. A configuration refresh must never
// replay a stale dashboard snapshot over an output that is currently being driven.
bool sameSegmentHardwareConfig(const SegmentConfig& a, const SegmentConfig& b) {
  return strcmp(a.id, b.id) == 0 && strcmp(a.type, b.type) == 0 && a.pin == b.pin &&
         a.autoOffDelay == b.autoOffDelay && a.pwmFrequency == b.pwmFrequency &&
         a.adcSampleIntervalMs == b.adcSampleIntervalMs && a.adcDeltaThreshold == b.adcDeltaThreshold &&
         a.adcHighThreshold == b.adcHighThreshold && a.adcLowThreshold == b.adcLowThreshold &&
         a.pwmResolution == b.pwmResolution && a.adcResolution == b.adcResolution && a.nodeId == b.nodeId &&
         a.remotePin == b.remotePin && a.isVirtual == b.isVirtual && a.isModuleChannel == b.isModuleChannel;
}

bool isOutputType(const SegmentConfig& segment) {
  return strcmp(segment.type, "output") == 0 || strcmp(segment.type, "analog_output") == 0;
}

struct OutputStateSnapshot {
  bool valid = false;
  bool analog = false;
  bool digitalState = false;
  int16_t analogValue = -1;
};

bool sameOutputIdentity(const SegmentConfig& previous, const SegmentConfig& next) {
  return previous.pin == next.pin && strcmp(previous.id, next.id) == 0 &&
         strcmp(previous.type, next.type) == 0 && previous.isVirtual == next.isVirtual &&
         previous.isModuleChannel == next.isModuleChannel && previous.nodeId == next.nodeId &&
         previous.remotePin == next.remotePin && isOutputType(previous);
}

OutputStateSnapshot captureOutputState(const SegmentConfig& previous, const SegmentConfig& next,
                                       PinManager* pinManager) {
  OutputStateSnapshot snapshot;
  if (pinManager == nullptr || !sameOutputIdentity(previous, next)) return snapshot;

  snapshot.analog = strcmp(previous.type, "analog_output") == 0;
  if (snapshot.analog) {
    snapshot.analogValue = pinManager->getPinAnalogValue(previous.pin);
    snapshot.valid = snapshot.analogValue >= 0;
  } else {
    snapshot.digitalState = pinManager->getPinState(previous.pin);
    snapshot.valid = true;
  }
  return snapshot;
}

void restoreOutputState(const SegmentConfig& next, const OutputStateSnapshot& snapshot, PinManager* pinManager) {
  if (pinManager == nullptr || !snapshot.valid) return;
  if (snapshot.analog) {
    pinManager->setAnalogValueById(next.id, static_cast<uint16_t>(snapshot.analogValue));
  } else {
    pinManager->setStateById(next.id, snapshot.digitalState);
  }
}

bool applyIncrementalSegment(const SegmentConfig& incoming, SegmentReconcileContext& context) {
  if (!incoming.valid || context.pinManager == nullptr) return false;

  int matchedIndex = -1;
  SegmentConfig previous;
  uint64_t searchMask = context.initialMask;
  while (searchMask != 0ULL) {
    const uint8_t index = static_cast<uint8_t>(__builtin_ctzll(searchMask));
    searchMask &= (searchMask - 1ULL);
    if ((context.matchedMask & (1ULL << index)) != 0ULL) continue;

    if (!context.pinManager->exportConfigSegmentAt(index, previous)) continue;
    if (strcmp(previous.id, incoming.id) == 0 || previous.pin == incoming.pin) {
      matchedIndex = index;
      break;
    }
  }

  if (matchedIndex < 0) {
    if (!applySegment(incoming, context.pinManager, context.auxNodeManager, context.hwModuleManager)) return false;
    context.changedCount++;
    return true;
  }

  context.matchedMask |= (1ULL << matchedIndex);

  if (sameSegmentHardwareConfig(previous, incoming)) {
    if (sameRuleConfig(previous.rule, incoming.rule)) return true;
    if (context.pinManager->updateSegmentRule(incoming.id, incoming.rule)) {
      context.changedCount++;
      return true;
    }
  }

  const OutputStateSnapshot outputState = captureOutputState(previous, incoming, context.pinManager);
  context.pinManager->removeSegmentByIdOrPin(previous.id, previous.pin);
  if (!applySegment(incoming, context.pinManager, context.auxNodeManager, context.hwModuleManager)) return false;
  restoreOutputState(incoming, outputState, context.pinManager);
  context.changedCount++;
  return true;
}

void finishReconcile(SegmentReconcileContext& context) {
  if (context.pinManager == nullptr) return;
  uint64_t removedMask = context.initialMask & ~context.matchedMask;
  while (removedMask != 0ULL) {
    const uint8_t index = static_cast<uint8_t>(__builtin_ctzll(removedMask));
    removedMask &= (removedMask - 1ULL);
    SegmentConfig stale;
    if (context.pinManager->exportConfigSegmentAt(index, stale)) {
      if (context.pinManager->removeSegmentByIdOrPin(stale.id, stale.pin)) {
        context.changedCount++;
      }
    }
  }
}

SegmentReconcileContext beginReconcile(PinManager* pinManager, AuxNodeManager* auxNodeManager,
                                       HwModuleManager* hwModuleManager) {
  return {pinManager, auxNodeManager, hwModuleManager,
          pinManager != nullptr ? pinManager->getActiveSlotMask() : 0ULL, 0ULL, 0};
}

void onStreamSegment(const SegmentConfig& segment, void* userData) {
  auto* context = static_cast<SegmentReconcileContext*>(userData);
  if (context != nullptr) applyIncrementalSegment(segment, *context);
}

} // namespace

bool applySegment(const SegmentConfig& seg, PinManager* pinManager, AuxNodeManager* auxNodeManager,
                  HwModuleManager* hwModuleManager) {
  if (pinManager == nullptr || !seg.valid) {
    return false;
  }

  const SegmentType sType = parseSegmentType(seg.type);
  bool added = false;

  if (seg.isModuleChannel) {
    if (hwModuleManager != nullptr && !hwModuleManager->isChannelValid(seg.nodeId, seg.remotePin)) {
      WARNINGF(
          FMT_COMPILE("[ConfigApplier] Skipping module segment '{}' (vpin={:d}): mod#{:d} ch={:d} not registered."),
          seg.id, seg.pin, seg.nodeId, seg.remotePin);
      return false;
    }
    added = pinManager->addModuleChannelSegment(seg.id, sType, seg.pin, seg.nodeId, seg.remotePin, seg.autoOffDelay,
                                                seg.rule);
  } else if (seg.isVirtual) {
    if (auxNodeManager != nullptr && !auxNodeManager->hasNodeId(seg.nodeId)) {
      WARNINGF(FMT_COMPILE("[ConfigApplier] Skipping virtual segment '{}' (vpin={:d}): aux node #{:d} not registered."),
               seg.id, seg.pin, seg.nodeId);
      return false;
    }
    added =
        pinManager->addVirtualSegment(seg.id, sType, seg.pin, seg.nodeId, seg.remotePin, seg.autoOffDelay, seg.rule,
                                      seg.pwmResolution, seg.pwmFrequency, seg.adcResolution, seg.adcSampleIntervalMs,
                                      seg.adcDeltaThreshold, seg.adcHighThreshold, seg.adcLowThreshold);
  } else {
    added = pinManager->addSegment(seg.id, sType, seg.pin, seg.autoOffDelay, seg.rule, seg.pwmResolution,
                                   seg.pwmFrequency, seg.adcResolution, seg.adcSampleIntervalMs, seg.adcDeltaThreshold,
                                   seg.adcHighThreshold, seg.adcLowThreshold);
  }

  if (added) {
    if (sType == SegmentType::AnalogOutput) {
      if (seg.analogValue > 0) {
        pinManager->setAnalogValueById(seg.id, seg.analogValue);
      }
      INFOF(FMT_COMPILE(
                "[ConfigApplier] {}Pin {:d} registered (id={}, type=analog_output, duty={:d}, {:d}-bit @ {:d}Hz)"),
            seg.isVirtual ? "Virtual " : "", seg.pin, seg.id, seg.analogValue, seg.pwmResolution, seg.pwmFrequency);
    } else if (sType == SegmentType::AnalogInput) {
      INFOF(FMT_COMPILE("[ConfigApplier] {}Pin {:d} registered (id={}, type=analog_input, {:d}-bit sint={:d}ms "
                        "delta={:d} ath={:d} atl={:d})"),
            seg.isVirtual ? "Virtual " : "", seg.pin, seg.id, seg.adcResolution, seg.adcSampleIntervalMs,
            seg.adcDeltaThreshold, seg.adcHighThreshold, seg.adcLowThreshold);
    } else {
      pinManager->setStateById(seg.id, seg.value);
      INFOF(FMT_COMPILE("[ConfigApplier] {}Pin {:d} registered (id={}, value={:d})"), seg.isVirtual ? "Virtual " : "",
            seg.pin, seg.id, seg.value);
    }
    return true;
  }

  WARNINGF(FMT_COMPILE("[ConfigApplier] Failed to register {}pin {:d} (id={})"),
           seg.isModuleChannel ? "module " : (seg.isVirtual ? "virtual " : ""), seg.pin, seg.id);
  return false;
}

int apply(const ParseResult& config, PinManager* pinManager, AuxNodeManager* auxNodeManager,
          HwModuleManager* hwModuleManager) {
  if (pinManager == nullptr || !config.success) {
    WARNING("[ConfigApplier] Config not valid, skipping.");
    return 0;
  }

  SegmentReconcileContext context = beginReconcile(pinManager, auxNodeManager, hwModuleManager);
  for (int i = 0; i < MAX_SEGMENTS; ++i) {
    if (config.segments[i].valid) applyIncrementalSegment(config.segments[i], context);
  }
  finishReconcile(context);

  INFOF(FMT_COMPILE("[ConfigApplier] Reconciled {:d} segments ({:d} changed)."), pinManager->getActiveCount(),
        context.changedCount);
  return context.changedCount;
}

int applyStream(const char* payload, PinManager* pinManager, AuxNodeManager* auxNodeManager,
                HwModuleManager* hwModuleManager) {
  if (payload == nullptr || payload[0] == '\0' || pinManager == nullptr) return 0;

  uniuno::AchaemenidConfigProtocol parser;
  const auto validateStreamSegment = [](const SegmentConfig&, void*) {};
  if (!parser.parseStream(payload, nullptr, validateStreamSegment, nullptr)) {
    WARNING("[ConfigApplier] Streamed config validation failed; existing segments were left untouched.");
    return 0;
  }

  SegmentReconcileContext context = beginReconcile(pinManager, auxNodeManager, hwModuleManager);
  if (!parser.parseStream(payload, nullptr, onStreamSegment, &context)) {
    WARNING("[ConfigApplier] Streamed config application failed.");
    return 0;
  }
  finishReconcile(context);

  INFOF(FMT_COMPILE("[ConfigApplier] Reconciled {:d} streamed segments ({:d} changed)."), pinManager->getActiveCount(),
        context.changedCount);
  return context.changedCount;
}

} // namespace ConfigApplier
