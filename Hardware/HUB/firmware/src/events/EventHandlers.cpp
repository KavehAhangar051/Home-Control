#include "EventHandlers.h"
#include <ProjectConfig.h>
#include <Optimization/PsramAlloc.h>
#include <core/Globals.h>
#include <AppEvents.h>
#include <Utilities/logging.h>
#include <setup/NetworkStorage.h>
#include <core/WebSocketServer.h>
#include <core/WebSocketClient.h>
#include <AchaemenidMQTT.h>
#include <AchaemenidBus.h>
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
#include <AchaemenidBLE.h>
#endif
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
#include <AchaemenidEspNow.h>
#endif
#include <BootManager.h>
#include <ConfigApplier.h>
#include <ISegmentStorage.h>
#include <IAuxNodeStorage.h>
#include <IHwModuleStorage.h>
#include <WiFi.h>
#include <Arduino.h>
#include <cstdio>
#include <cstring>
#include <memory>

namespace {

constexpr uint8_t kNvsDirtySegments = 1U << 0;
constexpr uint8_t kNvsDirtyAuxNodes = 1U << 1;
constexpr uint8_t kNvsDirtyHwModules = 1U << 2;
constexpr uint32_t kNvsPersistDebounceMs = 250UL;

uint8_t s_nvsDirtyMask = 0U;
const char* s_nvsLastReason = "batch";
uniuno::TaskHandle s_nvsPersistTask;
uniuno::TaskHandle s_restartTask;

void flushPendingNvsPersistence() {
  const uint8_t mask = s_nvsDirtyMask;
  if (mask == 0U) return;
  const char* reason = (s_nvsLastReason != nullptr) ? s_nvsLastReason : "batch";

  if ((mask & kNvsDirtyAuxNodes) != 0U) {
    s_nvsDirtyMask &= static_cast<uint8_t>(~kNvsDirtyAuxNodes);
    if (auxNodeStorage != nullptr) {
      auxNodeStorage->saveAuxNodes(auxNodeManager);
    } else {
      WARNINGF("[AuxStorage] Cannot persist after %s: storage unavailable", reason);
    }
  }

  if ((mask & kNvsDirtyHwModules) != 0U) {
    s_nvsDirtyMask &= static_cast<uint8_t>(~kNvsDirtyHwModules);
    if (hwModuleStorage != nullptr) {
      hwModuleStorage->saveHwModules(hwModuleManager);
    } else {
      WARNINGF("[HwModStorage] Cannot persist after %s: storage unavailable", reason);
    }
  }

  if ((mask & kNvsDirtySegments) != 0U) {
    s_nvsDirtyMask &= static_cast<uint8_t>(~kNvsDirtySegments);
    if (segmentStorage != nullptr) {
      // Persist one segment at a time. Streaming from PinManager avoids large ParseResult allocations.
      if (!segmentStorage->saveSegmentConfig(pinManager)) {
        ERRORF("[SegStorage] Failed to persist segment configuration after %s; previous NVS bank remains active",
               reason);
      }
    } else {
      WARNINGF("[SegStorage] Cannot persist after %s: storage unavailable", reason);
    }
  }
}

uniuno::AsyncState nvsPersistTaskThunk(void*) {
  flushPendingNvsPersistence();
  return uniuno::AsyncState::Pending;
}

uniuno::AsyncState delayedRestartThunk(void*) {
  Serial.flush();
  ESP.restart();
  return uniuno::AsyncState::Resolved;
}

void scheduleNvsPersist(uint8_t dirtyBit, const char* reason) {
  s_nvsDirtyMask |= dirtyBit;
  s_nvsLastReason = reason;
  if (s_nvsPersistTask.isValid()) {
    // Coalesce bursts of segment/rule/aux/hw updates into one deferred Background NVS flush.
    s_nvsPersistTask.scheduleAfter(kNvsPersistDebounceMs);
  } else {
    flushPendingNvsPersistence();
  }
}

} // namespace

static void publishLocalOrMqttState(const char* payload, size_t len, bool warnOnMqttFailure = false, int pin = -1,
                                    const char* source = nullptr) {
  if (payload == nullptr || len == 0) return;
  if (wsServer != nullptr) {
    wsServer->broadcastState(payload, len);
  }
#if defined(ESP32) && ACHAEMENID_ENABLE_BLE
  if (bleServer != nullptr) {
    bleServer->broadcastState(payload);
  }
#endif
  const bool suppressMqttForLocalWs = (wsServer != nullptr && wsServer->hasActiveDashboardClients());
  if (suppressMqttForLocalWs) return;

  const bool mqttPublished = mqttClient.publishState(payload, len);
  if (warnOnMqttFailure && !mqttPublished) {
    WARNINGF("[StateSync] MQTT publish failed for pin %d (source=%s); dashboard may remain stale", pin,
             source != nullptr ? source : "unknown");
  }
}

static void persistCurrentSegmentConfig(const char* reason) {
  scheduleNvsPersist(kNvsDirtySegments, reason);
}

static void persistCurrentAuxNodeConfig(const char* reason) {
  scheduleNvsPersist(kNvsDirtyAuxNodes, reason);
}

static void persistCurrentHwModuleConfig(const char* reason) {
  scheduleNvsPersist(kNvsDirtyHwModules, reason);
}

static void dispatchVirtualCommandIfApplicable(int pin, bool state, int16_t analogValue, uint8_t resolution) {
  if (!eventBus.hasListeners<VirtualPinCommandEvent>()) {
    return;
  }

  uint8_t nodeId = AUX_NODE_ID_LOCAL;
  uint8_t remotePin = REMOTE_PIN_UNSET;
  if (!pinManager.getVirtualBinding(pin, nodeId, remotePin)) {
    return;
  }

  const AuxNodeConfig* node = auxNodeManager.getNodeById(nodeId);
  VirtualPinCommandEvent cmd{};
  cmd.virtualPin = pin;
  cmd.nodeId = nodeId;
  cmd.remotePin = remotePin;
  cmd.segmentType = static_cast<uint8_t>(pinManager.getSegmentTypeByPin(pin));
  cmd.state = state;
  cmd.analogValue = analogValue;
  cmd.resolution = resolution;
  if (node != nullptr) {
    memcpy(cmd.mac, node->mac, 6);
  } else {
    memset(cmd.mac, 0, sizeof(cmd.mac));
    WARNINGF("[VirtualBus] Virtual pin %d targets unregistered node #%u", pin, nodeId);
  }
  eventBus.dispatch(cmd);
}

/**
 * @brief Realtime Policy Guard: Halts external PinStateChangeRequestEvent via EventPropagation::Stop
 *        when the target pin is currently owned by a hardware Rule (e.g., button mode).
 */
auto guardRuleControlledPinRequest = [](PinStateChangeRequestEvent* evt) -> uniuno::EventPropagation {
  if (evt == nullptr) return uniuno::EventPropagation::Stop;
  if (pinManager.getIsHandledByPin(evt->pin)) {
    WARNINGF("[Event] Pin %d is currently handled by a Rule. Ignoring external request.", evt->pin);
    return uniuno::EventPropagation::Stop;
  }
  return uniuno::EventPropagation::Continue;
};

/**
 * @brief Listener: Applies approved pin state change requests directly to hardware.
 */
auto onPinChangeRequest = [](PinStateChangeRequestEvent* evt) {
  if (evt == nullptr) return;

  lightingEffects.stopPin(evt->pin, false);

  bool changed = false;
  if (evt->analogValue >= 0 && pinManager.isAnalogOutputPin(evt->pin)) {
    changed = pinManager.setPinAnalogValue(evt->pin, static_cast<uint16_t>(evt->analogValue));
  } else {
    const bool targetState = (evt->analogValue >= 0) ? (evt->analogValue > 0) : evt->state;
    changed = pinManager.setPinState(evt->pin, targetState);
  }

  if (changed) {
    // Every newer command supersedes the previous auto-off deadline, including OFF
    // and ON commands without a timer.
    uniuno::TimerHandle existing = pinManager.getTimerIdByPin(evt->pin);
    if (existing.isActive()) existing.cancel();
    pinManager.setTimerIdByPin(evt->pin, uniuno::TimerHandle());

    const bool actualState = pinManager.getPinState(evt->pin);
    const int16_t actualAnalog = pinManager.getPinAnalogValue(evt->pin);
    const uint8_t actualRes = pinManager.getPinPwmResolution(evt->pin);

    // Dispatch state feedback to local WebSocket dashboard BEFORE Serial UART logging
    // so UART TX FIFO stalls can never add latency to the command-to-UI confirmation path.
    // Only suppress Cloudflare sync for commands that originated from Cloudflare.
    // MQTT and local WebSocket changes must be reported to the durable state owner.
    const bool syncCloudflare = (evt->origin != PinStateChangeOrigin::Cloudflare);
    PinStateChangedEvent changedEvt{evt->pin, actualState, syncCloudflare, evt->origin, actualAnalog, actualRes};
    eventBus.dispatch(changedEvt);

    if (actualAnalog >= 0) {
      INFOF("[Event] Pin %d PWM changed to %d (%u-bit, %s) via Request", evt->pin, static_cast<int>(actualAnalog),
            static_cast<unsigned int>(actualRes), actualState ? "ON" : "OFF");
    } else {
      INFOF("[Event] Pin %d state changed to %s via Request", evt->pin, actualState ? "ON" : "OFF");
    }

    // Handle Auto-Off if requested (works for both digital outputs and PWM analog_output)
    if (actualState && evt->auto_off > 0) {
      int delay = evt->auto_off;
      int pin = evt->pin;

      uniuno::TimerHandle newTimer = appTimer->setTimeout(
          [pin, delay] {
            // Check if still handled
            if (pinManager.getIsHandledByPin(pin)) return;

            // Turn off locally (for PWM, sets duty=0 while keeping lastNonZeroValue)
            if (pinManager.setPinState(pin, false)) {
              INFOF("[AutoOff] Pin %d turned OFF automatically", pin);
              dispatchVirtualCommandIfApplicable(pin, false, pinManager.getPinAnalogValue(pin),
                                                 pinManager.getPinPwmResolution(pin));

              // Natural expiry of a Dashboard-owned output timer is intentionally
              // silent: the Dashboard already runs the matching countdown locally.
            }
          },
          delay * 1000);

      pinManager.setTimerIdByPin(evt->pin, newTimer);
      INFOF("[AutoOff] Scheduled auto-off for pin %d in %ds", evt->pin, delay);
    }
  } else {
    if (evt->origin == PinStateChangeOrigin::Cloudflare && pinManager.hasPin(evt->pin)) {
      const SegmentType sType = pinManager.getSegmentTypeByPin(evt->pin);
      if (sType == SegmentType::Input || sType == SegmentType::AnalogInput) {
        return;
      }
    }
    WARNINGF("[Event] Failed to set pin %d (not found or incompatible segment type)", evt->pin);
  }
};

/**
 * @brief Listener: Handles dynamic segment add requests.
 */
auto onSegmentAdd = [](SegmentAddRequestEvent* evt) {
  if (evt == nullptr || evt->id == nullptr || evt->type == nullptr) return;
  const SegmentType sType = parseSegmentType(evt->type);
  const bool success = pinManager.upsertSegment(evt->id, sType, evt->pin, 0, PinEntry::emptyRule(), evt->pwmResolution,
                                                evt->pwmFrequency, evt->adcResolution, evt->adcSampleIntervalMs,
                                                evt->adcDeltaThreshold, evt->adcHighThreshold, evt->adcLowThreshold);
  if (success) {
    if (sType == SegmentType::AnalogOutput && evt->initialValue > 0) {
      pinManager.setPinAnalogValue(evt->pin, evt->initialValue);
    }
    INFOF("[Event] Segment '%s' (%s) active on pin %d", evt->id, segmentTypeToString(sType), evt->pin);
    persistCurrentSegmentConfig("segment add");
  }
};

/**
 * @brief Listener: Handles dynamic segment remove requests.
 */
auto onSegmentRemove = [](SegmentRemoveRequestEvent* evt) {
  if (evt == nullptr) return;
  if (evt->pin >= 0) {
    lightingEffects.stopPin(evt->pin, false);
  }
  const bool success = pinManager.removeSegmentByIdOrPin(evt->id, evt->pin);
  if (success) {
    if (evt->pin >= 0) {
      INFOF("[Event] Segment '%s' (pin %d) removed", evt->id ? evt->id : "", evt->pin);
    } else {
      INFOF("[Event] Segment '%s' removed", evt->id ? evt->id : "");
    }
    persistCurrentSegmentConfig("segment remove");
  }
};

auto onSegmentUpdateRule = [](SegmentUpdateRuleRequestEvent* evt) {
  if (evt == nullptr) return;
  if (pinManager.updateSegmentRuleByPin(evt->pin, evt->rule)) {
    INFOF("[Event] Rule updated for input GPIO%d (high=%d low=%d ranges=%u active=%d)", evt->pin,
          evt->rule.highActionCount, evt->rule.lowActionCount, static_cast<unsigned int>(evt->rule.analogRangeCount),
          evt->rule.active);
    persistCurrentSegmentConfig("segment rule update");
  } else {
    WARNINGF("[Event] Rule update rejected for input GPIO%d (not registered as a digital or analog input)", evt->pin);
  }
};

auto onSegmentUpdateAnalogInputConfig = [](SegmentUpdateAnalogInputConfigRequestEvent* evt) {
  if (evt == nullptr) return;
  if (pinManager.updateAnalogInputConfigByPin(evt->pin, evt->sampleIntervalMs, evt->deltaThreshold, evt->highThreshold,
                                              evt->lowThreshold, evt->resolution)) {
    INFOF("[Event] Analog input config updated for GPIO%d", evt->pin);
    persistCurrentSegmentConfig("analog input config update");
  } else {
    WARNINGF("[Event] Analog input config update rejected for GPIO%d (not an analog_input segment)", evt->pin);
  }
};

auto onAnalogInputReadRequest = [](AnalogInputReadRequestEvent* evt) {
  if (evt == nullptr) return;
  AdcSampleResult sample;
  if (pinManager.readAnalogInputNow(evt->pin, sample)) {
    const uint8_t res = pinManager.getPinAdcResolution(evt->pin);
    PinStateChangedEvent changedEvt{
        evt->pin, sample.thresholdState, true, PinStateChangeOrigin::Local, static_cast<int16_t>(sample.value), res};
    eventBus.dispatch(changedEvt);
    INFOF("[Event] On-demand ADC read GPIO%d -> %u (%u-bit, state=%s)", evt->pin, sample.value, res,
          sample.thresholdState ? "HIGH" : "LOW");
  } else {
    WARNINGF("[Event] On-demand ADC read rejected for GPIO%d (not an analog_input segment)", evt->pin);
  }
};

auto onAuxNodeUpsert = [](AuxNodeUpsertRequestEvent* evt) {
  if (evt == nullptr) return;
  if (auxNodeManager.upsertNode(evt->nodeId, evt->mac, evt->pinCapacity, evt->chipType, evt->name)) {
    persistCurrentAuxNodeConfig("aux node upsert");
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
    if (espNow != nullptr) {
      espNow->syncAllPeers();
      espNow->sendStateSync(evt->nodeId);
    }
#endif
    char macText[18];
    formatMacAddress(evt->mac, macText, sizeof(macText));
    char ackBuf[160];
    const int ackLen = std::snprintf(
        ackBuf, sizeof(ackBuf),
        "{\"type\":\"aux_node_ack\",\"action\":\"upsert\",\"id\":%u,\"mac\":\"%s\",\"cap\":%u,\"chip\":%u}",
        evt->nodeId, macText, evt->pinCapacity, static_cast<unsigned int>(evt->chipType));
    if (ackLen > 0) {
      const size_t safeLen =
          static_cast<size_t>(ackLen) < sizeof(ackBuf) ? static_cast<size_t>(ackLen) : (sizeof(ackBuf) - 1);
      publishLocalOrMqttState(ackBuf, safeLen);
    }
  }
};

auto onAuxNodeRemove = [](AuxNodeRemoveRequestEvent* evt) {
  if (evt == nullptr) return;
  uint8_t removedId = AUX_NODE_ID_LOCAL;
  const bool removed = auxNodeManager.removeNodeByIdOrMac(evt->nodeId, evt->hasMac ? evt->mac : nullptr, &removedId);
  if (removed) {
    if (evt->cascadeSegments && removedId != AUX_NODE_ID_LOCAL) {
      const int removedSegs = pinManager.removeSegmentsByNodeId(removedId);
      if (removedSegs > 0) {
        INFOF("[Event] Cascade-removed %d virtual segment(s) bound to Aux Node #%u", removedSegs, removedId);
        persistCurrentSegmentConfig("aux node cascade remove");
      }
    }
    persistCurrentAuxNodeConfig("aux node remove");
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
    if (espNow != nullptr) {
      espNow->syncAllPeers();
    }
#endif
    char ackBuf[96];
    const int ackLen =
        std::snprintf(ackBuf, sizeof(ackBuf), "{\"type\":\"aux_node_ack\",\"action\":\"delete\",\"id\":%u}", removedId);
    if (ackLen > 0) {
      const size_t safeLen =
          static_cast<size_t>(ackLen) < sizeof(ackBuf) ? static_cast<size_t>(ackLen) : (sizeof(ackBuf) - 1);
      publishLocalOrMqttState(ackBuf, safeLen);
    }
  }
};

auto onVirtualSegmentAdd = [](VirtualSegmentAddRequestEvent* evt) {
  if (evt == nullptr || evt->id == nullptr || evt->type == nullptr) return;
  if (!auxNodeManager.hasNodeId(evt->nodeId)) {
    WARNINGF("[Event] Rejected virtual segment '%s' (vpin %d): Aux Node #%u is not registered", evt->id,
             evt->virtualPin, evt->nodeId);
    return;
  }

  const SegmentType sType = parseSegmentType(evt->type);
  const bool success = pinManager.upsertVirtualSegment(
      evt->id, sType, evt->virtualPin, evt->nodeId, evt->remotePin, 0, PinEntry::emptyRule(), evt->pwmResolution,
      evt->pwmFrequency, evt->adcResolution, evt->adcSampleIntervalMs, evt->adcDeltaThreshold, evt->adcHighThreshold,
      evt->adcLowThreshold);
  if (success) {
    if (sType == SegmentType::AnalogOutput && evt->initialValue > 0) {
      pinManager.setPinAnalogValue(evt->virtualPin, evt->initialValue);
    }
    INFOF("[Event] Virtual segment '%s' (%s) active on vpin %d -> node #%u rpin %u", evt->id,
          segmentTypeToString(sType), evt->virtualPin, evt->nodeId, evt->remotePin);
    persistCurrentSegmentConfig("virtual segment add");
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
    if (espNow != nullptr) {
      espNow->sendStateSync(evt->nodeId);
    }
#endif
  }
};

auto onVirtualPinCommand = [](VirtualPinCommandEvent* evt) {
  if (evt == nullptr) return;
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
  if (espNow != nullptr) {
    espNow->sendPinCommand(*evt);
    return;
  }
#endif
  char macText[18];
  formatMacAddress(evt->mac, macText, sizeof(macText));
  INFOF("[VirtualBus] Queued wireless cmd -> node#%u (%s) rpin=%u vpin=%d state=%s val=%d", evt->nodeId, macText,
        evt->remotePin, evt->virtualPin, evt->state ? "ON" : "OFF", static_cast<int>(evt->analogValue));
};

auto onAuxNodesBootstrapped = [](AuxNodesBootstrappedEvent* evt) {
  if (evt == nullptr) return;
#if defined(ESP32) && ACHAEMENID_ENABLE_ESP_NOW
  if (espNow != nullptr) {
    espNow->syncAllPeers();
  }
#endif
  INFOF("[VirtualBus] Restored %d auxiliary ESP node(s) from NVS (ESP-NOW peers synced)", evt->nodeCount);
};

/**
 * @brief Async Listener 1 (High): Forwards outbound virtual segment transitions to the wireless transport hook.
 */
auto onPinChangedVirtualBridge = [](PinStateChangedEvent* evt) {
  if (evt == nullptr || evt->origin == PinStateChangeOrigin::PhysicalInput) return;
  dispatchVirtualCommandIfApplicable(evt->pin, evt->state, evt->analogValue, evt->resolution);
};

/**
 * @brief Async Listener 2 (Normal): Broadcasts command ACKs and pin updates over LAN WS / BLE / MQTT.
 */
auto onPinChangedLocalAndMqtt = [](PinStateChangedEvent* evt) {
  if (evt == nullptr) return;

  // A command ACK must never be interpreted as a new pin state.
  if (evt->origin == PinStateChangeOrigin::DashboardCommand) {
    char ackBuf[128];
    int ackLen = 0;
    if (evt->analogValue >= 0) {
      ackLen = std::snprintf(ackBuf, sizeof(ackBuf),
                             "{\"type\":\"command_ack\",\"pin\":%d,\"state\":%s,\"value\":%d,\"resolution\":%u}",
                             evt->pin, evt->state ? "true" : "false", static_cast<int>(evt->analogValue),
                             static_cast<unsigned int>(evt->resolution));
    } else {
      ackLen = std::snprintf(ackBuf, sizeof(ackBuf), "{\"type\":\"command_ack\",\"pin\":%d,\"state\":%s}", evt->pin,
                             evt->state ? "true" : "false");
    }
    if (ackLen > 0) {
      const size_t safeLen =
          static_cast<size_t>(ackLen) < sizeof(ackBuf) ? static_cast<size_t>(ackLen) : (sizeof(ackBuf) - 1);
      publishLocalOrMqttState(ackBuf, safeLen);
    }
    return;
  }

  const char* source = "local";
  switch (evt->origin) {
  case PinStateChangeOrigin::Automation:
    source = "automation";
    break;
  case PinStateChangeOrigin::PhysicalInput:
    source = "physical_input";
    break;
  case PinStateChangeOrigin::Cloudflare:
    source = "cloudflare";
    break;
  case PinStateChangeOrigin::Local:
    source = "local";
    break;
  case PinStateChangeOrigin::DashboardCommand:
    return;
  }

  char stateBuf[160];
  int stateLen = 0;
  if (evt->analogValue >= 0) {
    stateLen = std::snprintf(
        stateBuf, sizeof(stateBuf),
        "{\"type\":\"pin_update\",\"pin\":%d,\"state\":%s,\"value\":%d,\"resolution\":%u,\"source\":\"%s\"}", evt->pin,
        evt->state ? "true" : "false", static_cast<int>(evt->analogValue), static_cast<unsigned int>(evt->resolution),
        source);
  } else {
    stateLen =
        std::snprintf(stateBuf, sizeof(stateBuf), "{\"type\":\"pin_update\",\"pin\":%d,\"state\":%s,\"source\":\"%s\"}",
                      evt->pin, evt->state ? "true" : "false", source);
  }

  const size_t safeStateLen =
      stateLen > 0
          ? (static_cast<size_t>(stateLen) < sizeof(stateBuf) ? static_cast<size_t>(stateLen) : (sizeof(stateBuf) - 1))
          : 0;
  publishLocalOrMqttState(stateBuf, safeStateLen, true, evt->pin, source);
};

/**
 * @brief Async Listener 3 (Low): Synchronizes durable pin state and Cloudflare command confirmations.
 */
auto onPinChangedCloudflareSync = [](PinStateChangedEvent* evt) {
  if (evt == nullptr || evt->origin == PinStateChangeOrigin::DashboardCommand || wsClient == nullptr) return;
  const bool confirmCloudflareCommand = (evt->origin == PinStateChangeOrigin::Cloudflare);
  if (evt->syncCloudflare || confirmCloudflareCommand) {
    wsClient->syncPinState(evt->pin, evt->state, evt->analogValue, evt->resolution);
  }
};

/**
 * @brief Listener: Actions after config is loaded.
 */
auto onConfigLoaded = [](ConfigLoadedEvent* evt) {
  if (evt == nullptr) return;

  if (evt->hasParsedConfig) {
    if (evt->isAuxNodesProvided()) {
      const AuxNodeConfig* nodes = evt->getAuxNodes();
      const int nodeCount = evt->getAuxNodeCount();
      if (nodes != nullptr) {
        bool changed = false;
        bool seen[MAX_AUX_NODES] = {};
        for (int i = 0; i < nodeCount; ++i) {
          const AuxNodeConfig& node = nodes[i];
          if (!node.valid || !isValidAuxNodeId(node.nodeId)) continue;
          seen[node.nodeId - 1] = true;

          const AuxNodeConfig* current = auxNodeManager.getNodeById(node.nodeId);
          const bool unchanged = current != nullptr && macEquals(current->mac, node.mac) &&
                                 current->pinCapacity == node.pinCapacity && current->chipType == node.chipType &&
                                 strcmp(current->name, node.name) == 0;
          if (!unchanged) {
            changed =
                auxNodeManager.upsertNode(node.nodeId, node.mac, node.pinCapacity, node.chipType, node.name) || changed;
          }
        }

        for (int i = 0; i < MAX_AUX_NODES; ++i) {
          const AuxNodeConfig* current = auxNodeManager.getNodeBySlot(i);
          if (current != nullptr && !seen[current->nodeId - 1]) {
            changed = auxNodeManager.removeNodeById(current->nodeId) || changed;
          }
        }

        if (changed) persistCurrentAuxNodeConfig("incremental config apply");
      }
    }
    if (evt->isHwModulesProvided()) {
      const HwModuleConfig* mods = evt->getHwModules();
      const int modCount = evt->getHwModuleCount();
      if (mods != nullptr) {
        bool changed = false;
        bool seen[MAX_HW_MODULES] = {};
        for (int i = 0; i < modCount; ++i) {
          const HwModuleConfig& mod = mods[i];
          if (!mod.valid || !isValidHwModuleId(mod.moduleId)) continue;
          seen[mod.moduleId - 1] = true;

          const HwModuleConfig* current = hwModuleManager.getModuleById(mod.moduleId);
          bool unchanged = current != nullptr && current->kind == mod.kind &&
                           current->channelCount == mod.channelCount && current->param0 == mod.param0;
          for (uint8_t pin = 0; unchanged && pin < MAX_HW_MODULE_PINS; ++pin) {
            unchanged = current->pins[pin] == mod.pins[pin];
          }
          if (!unchanged) changed = hwModuleManager.upsertModule(mod) || changed;
        }

        for (int i = 0; i < MAX_HW_MODULES; ++i) {
          const HwModuleConfig* current = hwModuleManager.getModuleBySlot(i);
          if (current != nullptr && !seen[current->moduleId - 1]) {
            changed = hwModuleManager.removeModule(current->moduleId) || changed;
          }
        }

        if (changed) persistCurrentHwModuleConfig("incremental config apply");
      }
    }
    if (evt->isSegmentsProvided()) {
      hwModuleManager.beginBatch();
      int changedSegments = 0;
      if (evt->rawConfigPayload != nullptr) {
        changedSegments =
            ConfigApplier::applyStream(evt->rawConfigPayload, &pinManager, &auxNodeManager, &hwModuleManager);
      } else if (evt->parsed != nullptr) {
        changedSegments = ConfigApplier::apply(*evt->parsed, &pinManager, &auxNodeManager, &hwModuleManager);
      }
      hwModuleManager.endBatch();
      evt->pinCount = pinManager.getActiveCount();
      if (changedSegments > 0) persistCurrentSegmentConfig("incremental config apply");
    }
    configLoaded = true;
  }

  INFOF("[Event] Config loaded with %d pins.", evt->pinCount);
  bool hasSavedWifi = true;
  const bool wifiChanged = saveNetworkConfig(*evt, &hasSavedWifi);

  if (evt->hasParsedConfig && evt->isMdnsProvided() && bootManager != nullptr) {
    bootManager->refreshMdnsIdentity();
  }

  if (wifiChanged && evt->hasParsedConfig) {
    WARNING("[Network] WiFi credentials changed. Restarting to apply saved networks.");
    flushPendingNvsPersistence();
    mqttClient.disconnect(true);
    if (evt->isWifiProvided() && !hasSavedWifi) {
      WiFi.disconnect(false, true);
    }
    Serial.flush();
    s_restartTask.cancel();
    s_restartTask = executor.executeRawEventDriven(&delayedRestartThunk, nullptr, uniuno::TaskPriority::Background);
    if (s_restartTask.isValid()) {
      s_restartTask.scheduleAfter(250U);
    } else {
      ESP.restart();
    }
    return;
  }

  if (evt->mqtt.valid) {
    INFOF("[MQTT] Configuring dynamically: host=%s, port=%d, qos=%d", evt->mqtt.host, evt->mqtt.port, evt->mqtt.qos);
    mqttClient.begin(evt->mqtt.host, evt->mqtt.port, evt->mqtt.baseTopic, evt->mqtt.qos, evt->mqtt.user,
                     evt->mqtt.password);
    char cmdTopic[96];
    std::snprintf(cmdTopic, sizeof(cmdTopic), "%s" ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX, evt->mqtt.baseTopic);
    mqttClient.subscribe(cmdTopic);
    mqttClient.connect();
  } else if (mqttClient.getBaseTopicCStr()[0] != '\0') {
    char cmdTopic[96];
    std::snprintf(cmdTopic, sizeof(cmdTopic), "%s" ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX,
                  mqttClient.getBaseTopicCStr());
    mqttClient.subscribe(cmdTopic);
    mqttClient.connect();
  } else {
    WARNING("[MQTT] No valid MQTT config received from server or NVS. Using fallback.");
    mqttClient.begin(ACHAEMENID_FALLBACK_MQTT_HOST, ACHAEMENID_FALLBACK_MQTT_PORT, ACHAEMENID_FALLBACK_MQTT_TOPIC,
                     ACHAEMENID_FALLBACK_MQTT_QOS, ACHAEMENID_FALLBACK_MQTT_USER, ACHAEMENID_FALLBACK_MQTT_PASS);
    mqttClient.subscribe(ACHAEMENID_FALLBACK_MQTT_TOPIC ACHAEMENID_FALLBACK_MQTT_COMMAND_SUFFIX);
    mqttClient.connect();
  }
};

/**
 * @brief Listener: Handles requests to sync full state over MQTT.
 */
auto onStateSyncRequest = [](StateSyncRequestEvent* evt) {
  if (evt == nullptr) return;
  INFO("[Event] Syncing full state to MQTT...");
  constexpr size_t kStateBufSize = ACHAEMENID_STATE_SYNC_BUF_SIZE;
  std::unique_ptr<char, uniuno::PsramDeleter> stateBuf(static_cast<char*>(uniuno::psramPreferMalloc(kStateBufSize)));
  if (!stateBuf) {
    ERROR("[Event] Out of memory allocating state sync buffer");
    return;
  }
  const size_t stateLen = pinManager.exportStateJson(stateBuf.get(), kStateBufSize, &auxNodeManager);
  mqttClient.publishState(stateBuf.get(), stateLen, false);
  if (busEngine != nullptr &&
      (busEngine->activeBusCount() + busEngine->activeCodeCount() + busEngine->activeRuleCount()) > 0U) {
    // Reuse the same PSRAM scratch buffer with zero extra heap allocation.
    const size_t busLen = busEngine->exportStateJson(stateBuf.get(), kStateBufSize);
    if (busLen > 0U) {
      mqttClient.publishState(stateBuf.get(), busLen, false);
    }
  }
};

/**
 * @brief Listener: Handles CloudSyncRequestEvent to sync directly to Cloudflare
 */
auto onCloudSyncRequest = [](CloudSyncRequestEvent* evt) {
  if (evt == nullptr) return;
  if (wsClient) {
    wsClient->syncPinState(evt->pin, evt->state, evt->analogValue, evt->resolution);
  }
};

auto onCloudRuleEvent = [](CloudRuleEventRequestEvent* evt) {
  if (evt == nullptr || wsClient == nullptr) return;
  wsClient->reportRuleEvent(*evt);
};

/**
 * @brief Decoupled NetworkStatusEvent Listener 1 (High): Starts local LAN WebSocket server.
 */
auto onNetworkStatusLocalWs = [](NetworkStatusEvent* evt) {
  if (evt == nullptr || !evt->connected || wsServer == nullptr) return;
  wsServer->begin(81);
};

/**
 * @brief Decoupled NetworkStatusEvent Listener 2 (Normal): Coordinates MQTT TLS handshake & connect.
 */
auto onNetworkStatusMqtt = [](NetworkStatusEvent* evt) {
  if (evt == nullptr || !evt->connected) return;
  // TLS handshakes are serialized atomically via RadioCoordinator & the unified Core 0 netIo task.
  mqttClient.connect();
};

/**
 * @brief Decoupled NetworkStatusEvent Listener 3 (Low): Coordinates Cloudflare WS availability.
 */
auto onNetworkStatusCloudflare = [](NetworkStatusEvent* evt) {
  if (evt == nullptr || wsClient == nullptr) return;
  wsClient->setNetworkAvailable(evt->connected);
};

/**
 * @brief Async Listener: Publishes coalesced lighting ticks to the active dashboard transport.
 * Local WebSocket is preferred; MQTT is the fallback when no local dashboard is connected.
 */
auto onLightingEffectTick = [](LightingEffectTickEvent* evt) {
  if (evt == nullptr) return;
  char stateBuf[144];
  const int len = (evt->analogValue >= 0)
                      ? std::snprintf(stateBuf, sizeof(stateBuf),
                                      "{\"type\":\"pin_update\",\"pin\":%d,\"state\":%s,\"value\":%d,\"resolution\":%u,"
                                      "\"source\":\"automation\"}",
                                      evt->pin, evt->state ? "true" : "false", static_cast<int>(evt->analogValue),
                                      static_cast<unsigned int>(evt->resolution))
                      : std::snprintf(stateBuf, sizeof(stateBuf),
                                      "{\"type\":\"pin_update\",\"pin\":%d,\"state\":%s,\"source\":\"automation\"}",
                                      evt->pin, evt->state ? "true" : "false");
  if (len > 0) {
    const size_t safeLen =
        static_cast<size_t>(len) < sizeof(stateBuf) ? static_cast<size_t>(len) : (sizeof(stateBuf) - 1U);
    publishLocalOrMqttState(stateBuf, safeLen);
  }
};

/**
 * @brief Async Listener: Publishes lighting effect start/stop status over LAN WS / BLE / MQTT.
 */
auto onLightingEffectStatus = [](LightingEffectStatusEvent* evt) {
  if (evt == nullptr) return;
  char fxBuf[112];
  const int len =
      std::snprintf(fxBuf, sizeof(fxBuf), "{\"type\":\"lighting_effect\",\"pin\":%d,\"active\":%s,\"effect\":\"%s\"}",
                    evt->pin, evt->active ? "true" : "false", evt->effectType == LIGHT_EFFECT_FADE ? "fade" : "blink");
  if (len > 0) {
    const size_t safeLen = static_cast<size_t>(len) < sizeof(fxBuf) ? static_cast<size_t>(len) : (sizeof(fxBuf) - 1U);
    publishLocalOrMqttState(fxBuf, safeLen);
  }
};

/**
 * @brief Listener: Tracks dashboard online presence announcements.
 */
auto onDashboardPresence = [](DashboardPresenceEvent* evt) {
  if (evt == nullptr) return;
  isDashboardOnline = evt->isOnline;
};

void setupEventBus() {
  // Background deferred coalesced NVS persister (0% CPU when idle; collapses config bursts into 1 flush)
  s_nvsPersistTask.cancel();
  s_nvsPersistTask = executor.executeRawEventDriven(&nvsPersistTaskThunk, nullptr, uniuno::TaskPriority::Background);

  // Decoupled Event-Driven LightingEffectManager (zero raw C callbacks; emits via EventBus v2)
  lightingEffects.begin(&pinManager, &executor, &eventBus);

  // Attach EventBus v2 lock-free MPSC async pump directly to Executor v2 (0% idle CPU, Wake-on-Post)
  eventBus.attachExecutor(&executor, static_cast<uint8_t>(uniuno::TaskPriority::Normal));

  // Register all event listeners (Tier 1 zero-closure stateless & member delegates: 0 ClosurePool slots used!)
  // - Realtime Policy Guard (EventPropagation::Stop) runs before High-priority hardware actuation
  // - LightingEffectManager subscribes directly via Tier-1 member delegate (&LightingEffectManager::onCommand)
  // - Telemetry/Network/Cloud paths use independent 1-to-Many listeners + lock-free Async MPSC ring
  eventBus.on<PinStateChangeRequestEvent>(guardRuleControlledPinRequest, uniuno::EventPriority::Realtime);
  eventBus.on<PinStateChangeRequestEvent>(onPinChangeRequest, uniuno::EventPriority::High);
  eventBus.on<LightingEffectCommandEvent, uniuno::LightingEffectManager, &uniuno::LightingEffectManager::onCommand>(
      &lightingEffects, uniuno::ListenerOptions(uniuno::EventPriority::High));
  eventBus.on<SegmentAddRequestEvent>(onSegmentAdd, uniuno::EventPriority::Normal);
  eventBus.on<SegmentRemoveRequestEvent>(onSegmentRemove, uniuno::EventPriority::Normal);
  eventBus.on<SegmentUpdateRuleRequestEvent>(onSegmentUpdateRule, uniuno::EventPriority::Normal);
  eventBus.on<SegmentUpdateAnalogInputConfigRequestEvent>(onSegmentUpdateAnalogInputConfig,
                                                          uniuno::EventPriority::Normal);
  eventBus.on<AnalogInputReadRequestEvent>(onAnalogInputReadRequest, uniuno::EventPriority::High);
  eventBus.on<AuxNodeUpsertRequestEvent>(onAuxNodeUpsert, uniuno::EventPriority::Normal);
  eventBus.on<AuxNodeRemoveRequestEvent>(onAuxNodeRemove, uniuno::EventPriority::Normal);
  eventBus.on<VirtualSegmentAddRequestEvent>(onVirtualSegmentAdd, uniuno::EventPriority::Normal);
  eventBus.on<AuxNodesBootstrappedEvent>(onAuxNodesBootstrapped, uniuno::EventPriority::Normal);
  eventBus.on<ConfigLoadedEvent>(onConfigLoaded, uniuno::EventPriority::Normal);
  eventBus.on<StateSyncRequestEvent>(onStateSyncRequest, uniuno::EventPriority::Low);
  eventBus.on<DashboardPresenceEvent>(onDashboardPresence, uniuno::EventPriority::Normal);
  eventBus.on<CloudRuleEventRequestEvent>(onCloudRuleEvent, uniuno::EventPriority::Low);

  // True 1-to-Many NetworkStatusEvent fan-out (strict priority ordering: LAN WS -> MQTT TLS -> Cloudflare WS)
  eventBus.on<NetworkStatusEvent>(onNetworkStatusLocalWs, uniuno::EventPriority::High);
  eventBus.on<NetworkStatusEvent>(onNetworkStatusMqtt, uniuno::EventPriority::Normal);
  eventBus.on<NetworkStatusEvent>(onNetworkStatusCloudflare, uniuno::EventPriority::Low);

  // True 1-to-Many Async PinStateChangedEvent fan-out (Virtual Bridge -> LAN/BLE/MQTT -> Cloudflare Sync)
  eventBus.onAsync<PinStateChangedEvent>(onPinChangedVirtualBridge, uniuno::EventPriority::High);
  eventBus.onAsync<PinStateChangedEvent>(onPinChangedLocalAndMqtt, uniuno::EventPriority::Normal);
  eventBus.onAsync<PinStateChangedEvent>(onPinChangedCloudflareSync, uniuno::EventPriority::Low);

  // Non-blocking Async Lighting & Virtual/Cloud telemetry
  eventBus.onAsync<LightingEffectTickEvent>(onLightingEffectTick, uniuno::EventPriority::Low);
  eventBus.onAsync<LightingEffectStatusEvent>(onLightingEffectStatus, uniuno::EventPriority::Low);
  eventBus.onAsync<VirtualPinCommandEvent>(onVirtualPinCommand, uniuno::EventPriority::High);
  eventBus.onAsync<CloudSyncRequestEvent>(onCloudSyncRequest, uniuno::EventPriority::Low);
}
