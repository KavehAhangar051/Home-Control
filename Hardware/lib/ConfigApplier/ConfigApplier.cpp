#include "ConfigApplier.h"
#include <AuxNodeManager.h>
#include <HwModuleManager.h>
#include <Utilities/logging.h>

namespace ConfigApplier {

bool applySegment(const SegmentConfig& seg, PinManager* pinManager, AuxNodeManager* auxNodeManager,
                  HwModuleManager* hwModuleManager) {
  if (pinManager == nullptr || !seg.valid) {
    return false;
  }

  const SegmentType sType = parseSegmentType(seg.type);
  bool added = false;

  if (seg.isModuleChannel) {
    if (hwModuleManager != nullptr && !hwModuleManager->isChannelValid(seg.nodeId, seg.remotePin)) {
      WARNINGF("[ConfigApplier] Skipping module segment '%s' (vpin=%d): mod#%u ch=%u not registered.", seg.id,
               seg.pin, seg.nodeId, seg.remotePin);
      return false;
    }
    added = pinManager->addModuleChannelSegment(seg.id, sType, seg.pin, seg.nodeId, seg.remotePin, seg.autoOffDelay,
                                                seg.rule);
  } else if (seg.isVirtual) {
    if (auxNodeManager != nullptr && !auxNodeManager->hasNodeId(seg.nodeId)) {
      WARNINGF("[ConfigApplier] Skipping virtual segment '%s' (vpin=%d): aux node #%u not registered.", seg.id, seg.pin,
               seg.nodeId);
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
      INFOF("[ConfigApplier] %sPin %d registered (id=%s, type=analog_output, duty=%u, %u-bit @ %uHz)",
            seg.isVirtual ? "Virtual " : "", seg.pin, seg.id, seg.analogValue, seg.pwmResolution, seg.pwmFrequency);
    } else if (sType == SegmentType::AnalogInput) {
      INFOF("[ConfigApplier] %sPin %d registered (id=%s, type=analog_input, %u-bit sint=%ums delta=%u ath=%u atl=%u)",
            seg.isVirtual ? "Virtual " : "", seg.pin, seg.id, seg.adcResolution, seg.adcSampleIntervalMs,
            seg.adcDeltaThreshold, seg.adcHighThreshold, seg.adcLowThreshold);
    } else {
      pinManager->setStateById(seg.id, seg.value);
      INFOF("[ConfigApplier] %sPin %d registered (id=%s, value=%d)", seg.isVirtual ? "Virtual " : "", seg.pin, seg.id,
            seg.value);
    }
    return true;
  }

  WARNINGF("[ConfigApplier] Failed to register %spin %d (id=%s)",
           seg.isModuleChannel ? "module " : (seg.isVirtual ? "virtual " : ""), seg.pin, seg.id);
  return false;
}

int apply(const ParseResult& config, PinManager* pinManager, AuxNodeManager* auxNodeManager,
          HwModuleManager* hwModuleManager) {
  if (pinManager == nullptr) {
    return 0;
  }

  if (!config.success) {
    WARNING("[ConfigApplier] Config not valid, skipping.");
    return 0;
  }

  if (auxNodeManager != nullptr && config.auxNodesProvided) {
    for (int i = 0; i < MAX_AUX_NODES; ++i) {
      const AuxNodeConfig& node = config.auxNodes[i];
      if (!node.valid) continue;
      auxNodeManager->upsertNode(node.nodeId, node.mac, node.pinCapacity, node.chipType, node.name);
    }
  }

  if (hwModuleManager != nullptr && config.hwModulesProvided) {
    for (int i = 0; i < MAX_HW_MODULES; ++i) {
      const HwModuleConfig& mod = config.hwModules[i];
      if (!mod.valid) continue;
      hwModuleManager->upsertModule(mod);
    }
    hwModuleManager->beginBatch();
  }

  int applied = 0;

  for (int i = 0; i < MAX_SEGMENTS; i++) {
    if (applySegment(config.segments[i], pinManager, auxNodeManager, hwModuleManager)) {
      applied++;
    }
  }

  if (hwModuleManager != nullptr && config.hwModulesProvided) {
    hwModuleManager->endBatch();
  }

  INFOF("[ConfigApplier] Applied %d segments.", applied);
  return applied;
}

} // namespace ConfigApplier
