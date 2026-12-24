#include "../PinManager.h"
#include <AuxNodeManager.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaPinAsm.h>
#include <ProjectConfig.h>
#include <Utilities/FixedJsonWriter.h>
#include <Utilities/logging.h>
#include <Timer/Timer.h>
#include <cstdio>
#include <cstring>

PinManager::PinManager() : _timerManager(_registry), _stateManager(_registry) {}

PinManager::~PinManager() {}

unsigned long PinManager::getAutoOffRemainingMsByPin(int pin) const {
  const uniuno::TimerHandle timer = _timerManager.getTimerIdByPin(pin);
  return timer.getRemainingMs();
}

bool PinManager::exportConfigSegmentAt(int registryIndex, SegmentConfig& segment) const {
  segment.reset();
  const PinEntry* entry = _registry.getEntryByIndexConst(registryIndex);
  if (UNLIKELY(!entry || !entry->active)) return false;

  strncpy(segment.id, _registry.getSegmentId(registryIndex), sizeof(segment.id) - 1);
  segment.id[sizeof(segment.id) - 1] = '\0';
  const char* type = segmentTypeToString(entry->type);
  strncpy(segment.type, type, sizeof(segment.type) - 1);
  segment.type[sizeof(segment.type) - 1] = '\0';
  segment.pin = entry->pinNumber;
  segment.autoOffDelay = entry->autoOffDelay;
  segment.value = false;
  segment.analogValue = 0;
  segment.isVirtual = entry->isVirtual;
  segment.isModuleChannel = entry->isModuleChannel;
  segment.nodeId = (entry->isVirtual || entry->isModuleChannel) ? entry->nodeId : AUX_NODE_ID_LOCAL;
  segment.remotePin = (entry->isVirtual || entry->isModuleChannel) ? entry->remotePin : REMOTE_PIN_UNSET;

  if (entry->type == SegmentType::AnalogOutput) {
    if (entry->isVirtual) {
      segment.pwmResolution = entry->virt.pwmResolution;
      segment.pwmFrequency = entry->virt.pwmFrequency;
    } else if (entry->hasPwm) {
      segment.pwmResolution = entry->pwm.getResolution();
      segment.pwmFrequency = entry->pwm.getFrequency();
    } else {
      segment.pwmResolution = DEFAULT_PWM_RESOLUTION;
      segment.pwmFrequency = DEFAULT_PWM_FREQUENCY;
    }
  } else {
    segment.pwmResolution = DEFAULT_PWM_RESOLUTION;
    segment.pwmFrequency = DEFAULT_PWM_FREQUENCY;
  }

  if (entry->type == SegmentType::AnalogInput) {
    if (entry->isVirtual) {
      segment.adcResolution = entry->virt.adcResolution;
      segment.adcSampleIntervalMs = entry->virt.adcSampleIntervalMs;
      segment.adcDeltaThreshold = entry->virt.adcDeltaThreshold;
      segment.adcHighThreshold = entry->virt.adcHighThreshold;
      segment.adcLowThreshold = entry->virt.adcLowThreshold;
    } else if (entry->hasAdc) {
      segment.adcResolution = entry->adc.getResolution();
      segment.adcSampleIntervalMs = entry->adc.getSampleIntervalMs();
      segment.adcDeltaThreshold = entry->adc.getDeltaThreshold();
      segment.adcHighThreshold = entry->adc.getHighThreshold();
      segment.adcLowThreshold = entry->adc.getLowThreshold();
    } else {
      segment.adcResolution = DEFAULT_ADC_RESOLUTION;
      segment.adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS;
      segment.adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD;
      segment.adcHighThreshold = 0;
      segment.adcLowThreshold = 0;
    }
  } else {
    segment.adcResolution = DEFAULT_ADC_RESOLUTION;
    segment.adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS;
    segment.adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD;
    segment.adcHighThreshold = 0;
    segment.adcLowThreshold = 0;
  }

  segment.rule = entry->getRuleRef();
  segment.valid = true;
  return true;
}

void PinManager::exportConfig(ParseResult& out) const {
  out.reset();
  out.success = true;
  out.segmentsProvided = true;

  int target = 0;
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL && target < MAX_SEGMENTS) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    if (exportConfigSegmentAt(static_cast<int>(i), out.segments[target])) {
      ++target;
    }
  }
  out.count = target;
}

void PinManager::printStatus() const {
  Serial.println("========= Pin Manager Status =========");
  uniuno::fmt_util::serialPrintf("  Active pins: %d / %d\n", getActiveCount(), MAX_PINS);
  uint64_t mask = _registry.getActiveMask();
  while (mask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (!entry->active) continue;
    if (entry->isVirtual) {
      uniuno::fmt_util::serialPrintf(
          "  [%u] VIRTUAL id=%s type=%s vpin=%d -> node#%u rpin=%u state=%s val=%u autoOff=%ds\n",
          static_cast<unsigned int>(i), _registry.getSegmentId(static_cast<int>(i)), segmentTypeToString(entry->type),
          entry->pinNumber, entry->nodeId, entry->remotePin,
          PinStateManager::getEntryState(entry) ? "HIGH/ON" : "LOW/OFF",
          static_cast<unsigned int>(entry->virt.analogValue), entry->autoOffDelay);
      continue;
    }
    if (entry->isModuleChannel) {
      uniuno::fmt_util::serialPrintf("  [%u] MODULE id=%s type=%s vpin=%d -> mod#%u ch=%u state=%s autoOff=%ds\n",
                                     static_cast<unsigned int>(i), _registry.getSegmentId(static_cast<int>(i)),
                                     segmentTypeToString(entry->type), entry->pinNumber, entry->nodeId,
                                     entry->remotePin, PinStateManager::getEntryState(entry) ? "HIGH/ON" : "LOW/OFF",
                                     entry->autoOffDelay);
      continue;
    }
    if (entry->type == SegmentType::AnalogOutput) {
      const uint16_t val = entry->hasPwm ? entry->pwm.getValue() : 0;
      const uint16_t maxDuty = entry->hasPwm ? entry->pwm.getMaxDuty() : 255;
      const uint16_t lastVal = entry->hasPwm ? entry->pwm.getLastNonZeroValue() : 0;
      const uint8_t res = entry->hasPwm ? entry->pwm.getResolution() : DEFAULT_PWM_RESOLUTION;
      const uint16_t freq = entry->hasPwm ? entry->pwm.getFrequency() : DEFAULT_PWM_FREQUENCY;
      uniuno::fmt_util::serialPrintf(
          "  [%u] id=%s type=analog_output pin=%d duty=%u/%u (%u-bit @ %uHz) last=%u autoOff=%ds\n",
          static_cast<unsigned int>(i), _registry.getSegmentId(static_cast<int>(i)), entry->pinNumber, val, maxDuty,
          res, freq, lastVal, entry->autoOffDelay);
    } else if (entry->type == SegmentType::AnalogInput) {
      const uint16_t val = entry->hasAdc ? entry->adc.getValue() : 0;
      const uint16_t maxVal = entry->hasAdc ? entry->adc.getMaxValue() : 4095;
      const uint8_t res = entry->hasAdc ? entry->adc.getResolution() : DEFAULT_ADC_RESOLUTION;
      const bool thrState = entry->hasAdc ? entry->adc.getThresholdState() : false;
      const RuleConfig& ruleRef = entry->getRuleRef();
      uniuno::fmt_util::serialPrintf(
          "  [%u] id=%s type=analog_input pin=%d val=%u/%u (%u-bit sint=%ums delta=%u ath=%u atl=%u) "
          "state=%s rule=%s (high=%d low=%d ranges=%u)\n",
          static_cast<unsigned int>(i), _registry.getSegmentId(static_cast<int>(i)), entry->pinNumber, val, maxVal, res,
          entry->hasAdc ? entry->adc.getSampleIntervalMs() : DEFAULT_ADC_SAMPLE_INTERVAL_MS,
          entry->hasAdc ? entry->adc.getDeltaThreshold() : DEFAULT_ADC_DELTA_THRESHOLD,
          entry->hasAdc ? entry->adc.getHighThreshold() : 0, entry->hasAdc ? entry->adc.getLowThreshold() : 0,
          thrState ? "HIGH" : "LOW", ruleRef.active ? "active" : "inactive", ruleRef.highActionCount,
          ruleRef.lowActionCount, static_cast<unsigned int>(ruleRef.analogRangeCount));
    } else {
      const bool state = (entry->type == SegmentType::Input) ? entry->lastInputState
                                                             : (entry->hasGpio ? entry->gpio.getState() : false);
      const RuleConfig& ruleRef = entry->getRuleRef();
      uniuno::fmt_util::serialPrintf(
          "  [%u] id=%s type=%s pin=%d state=%s autoOff=%ds rule=%s (high=%d low=%d)\n", static_cast<unsigned int>(i),
          _registry.getSegmentId(static_cast<int>(i)), entry->type == SegmentType::Input ? "input" : "output",
          entry->pinNumber, state ? "HIGH/ON" : "LOW/OFF", entry->autoOffDelay, ruleRef.active ? "active" : "inactive",
          ruleRef.highActionCount, ruleRef.lowActionCount);
    }
  }
  Serial.println("======================================");
}

size_t PinManager::exportStateJson(char* outBuf, size_t outBufSize, const AuxNodeManager* auxNodes) const {
  uniuno::FixedJsonWriter writer(outBuf, outBufSize);
  writer.appendRaw("{\"type\":\"state_sync\",\"states\":{");

  const uint64_t activeMask = _registry.getActiveMask();
  uint64_t stateHighMask = 0ULL;
  uint64_t analogValMask = 0ULL;
  uint64_t analogResMask = 0ULL;
  uint64_t idMask = 0ULL;
  uint64_t virtualMask = 0ULL;
  uint64_t timerMask = 0ULL;
  int16_t analogVals[MAX_PINS];
  uint8_t analogRes[MAX_PINS];

  // Single O(active_pins) scan via Xtensa nsau emits "states" and classifies per-section
  // bitmasks so subsequent sections touch ONLY matching pins with zero redundant pin lookups.
  bool first = true;
  uint64_t scanMask = activeMask;
  while (scanMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(scanMask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (UNLIKELY(!entry->active)) continue;

    const uint64_t bit = 1ULL << i;
    const bool state = PinStateManager::getEntryState(entry);
    if (state) stateHighMask |= bit;

    if (!first) writer.appendChar(',');
    writer.appendChar('"');
    writer.appendInt(entry->pinNumber);
    writer.appendRaw("\":");
    writer.appendBool(state);
    first = false;

    const int16_t analogVal = PinStateManager::getEntryAnalogValue(entry);
    if (analogVal >= 0) {
      analogVals[i] = analogVal;
      analogValMask |= bit;
    }

    const uint8_t res = PinStateManager::getEntryAnalogResolution(entry);
    if (res > 0U) {
      analogRes[i] = res;
      analogResMask |= bit;
    }

    if (_registry.getSegmentId(static_cast<int>(i))[0] != '\0') {
      idMask |= bit;
    }

    if (entry->isVirtual) {
      virtualMask |= bit;
    }

    if (entry->type == SegmentType::Output || entry->type == SegmentType::AnalogOutput) {
      timerMask |= bit;
    }
  }

  writer.appendRaw("},\"values\":{");
  first = true;
  scanMask = analogValMask;
  while (scanMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(scanMask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (!first) writer.appendChar(',');
    writer.appendChar('"');
    writer.appendInt(entry->pinNumber);
    writer.appendRaw("\":");
    writer.appendInt(static_cast<int>(analogVals[i]));
    first = false;
  }

  writer.appendRaw("},\"resolutions\":{");
  first = true;
  scanMask = analogResMask;
  while (scanMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(scanMask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (!first) writer.appendChar(',');
    writer.appendChar('"');
    writer.appendInt(entry->pinNumber);
    writer.appendRaw("\":");
    writer.appendUInt(static_cast<unsigned int>(analogRes[i]));
    first = false;
  }

  // Expose live pin -> stored segment ID mapping before "timers" so dashboards
  // can detect or reconcile segment ID drift without breaking timers parsing.
  writer.appendRaw("},\"ids\":{");
  first = true;
  scanMask = idMask;
  while (scanMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(scanMask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (!first) writer.appendChar(',');
    writer.appendChar('"');
    writer.appendInt(entry->pinNumber);
    writer.appendRaw("\":\"");
    writer.appendJsonEscaped(_registry.getSegmentId(static_cast<int>(i)));
    writer.appendChar('"');
    first = false;
  }

  // Expose live virtual pin -> {node, rpin} bindings
  writer.appendRaw("},\"virtual\":{");
  first = true;
  scanMask = virtualMask;
  while (scanMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(scanMask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (!first) writer.appendChar(',');
    writer.appendChar('"');
    writer.appendInt(entry->pinNumber);
    writer.appendRaw("\":{\"node\":");
    writer.appendUInt(entry->nodeId);
    writer.appendRaw(",\"rpin\":");
    writer.appendUInt(entry->remotePin);
    writer.appendChar('}');
    first = false;
  }

  if (auxNodes != nullptr) {
    writer.appendRaw("},\"nodes\":");
    const size_t newLen = auxNodes->appendNodesJson(outBuf, outBufSize, writer.length());
    writer = uniuno::FixedJsonWriter(outBuf, outBufSize, newLen);
    writer.appendRaw(",\"timers\":{");
  } else {
    writer.appendRaw("},\"timers\":{");
  }

  first = true;
  scanMask = timerMask;
  while (scanMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(scanMask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    const unsigned long remainingMs =
        ((stateHighMask & (1ULL << i)) != 0ULL) ? _timerManager.getRemainingMs(entry->autoOffTimerId) : 0UL;
    if (!first) writer.appendChar(',');
    writer.appendChar('"');
    writer.appendInt(entry->pinNumber);
    writer.appendRaw("\":");
    // Exact ceil(remainingMs / 1000) via ~4-cycle reciprocal multiply (avoids ~40-cycle __udivsi3)
    const unsigned long remainingSec =
        (remainingMs > 0UL)
            ? static_cast<unsigned long>(uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(remainingMs) + 999U))
            : 0UL;
    writer.appendULong(remainingSec);
    first = false;
  }
  writer.appendRaw("}}");
  return writer.length();
}

String PinManager::exportStateJson(const AuxNodeManager* auxNodes) const {
  char buf[ACHAEMENID_STATE_SYNC_BUF_SIZE];
  const size_t len = exportStateJson(buf, sizeof(buf), auxNodes);
  String json;
  json.reserve(len + 1);
  json.concat(buf, len);
  return json;
}

size_t PinManager::exportStateBinary(uint8_t* outBuf, size_t outBufSize, const AuxNodeManager* auxNodes) const {
  if (outBuf == nullptr || outBufSize < uniuno::binary_protocol::V2_STATE_SYNC_HEADER_SIZE) {
    return 0U;
  }

  size_t pos = uniuno::binary_protocol::V2_STATE_SYNC_HEADER_SIZE;
  uint8_t segCount = 0U;
  uint64_t scanMask = _registry.getActiveMask();

  while (scanMask != 0ULL) {
    const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(scanMask);
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(i);
    if (UNLIKELY(!entry->active)) continue;

    const bool state = PinStateManager::getEntryState(entry);
    const int16_t analogVal = PinStateManager::getEntryAnalogValue(entry);
    const bool hasVal = (analogVal >= 0);
    const uint8_t res = hasVal ? PinStateManager::getEntryAnalogResolution(entry) : 0U;
    uint16_t timerSec = 0U;
    if (state && (entry->type == SegmentType::Output || entry->type == SegmentType::AnalogOutput)) {
      const unsigned long remMs = _timerManager.getRemainingMs(entry->autoOffTimerId);
      if (remMs > 0UL) {
        const uint32_t sec = uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(remMs) + 999U);
        timerSec = sec > 65535U ? 65535U : static_cast<uint16_t>(sec);
      }
    }
    const bool hasTmr = (timerSec > 0U);
    const bool hasVirt = entry->isVirtual;

    const size_t entrySize =
        2U + (hasVal ? 2U : 0U) + (hasTmr ? 2U : 0U) + (hasVirt ? 2U : 0U);
    if (pos + entrySize > outBufSize) break;

    outBuf[pos++] = static_cast<uint8_t>(entry->pinNumber & 0xFF);
    outBuf[pos++] = static_cast<uint8_t>(
        (state ? uniuno::binary_protocol::V2_SYNC_SEG_STATE_BIT : 0U) |
        (hasVal ? uniuno::binary_protocol::V2_SYNC_SEG_HAS_VAL_BIT : 0U) |
        (hasTmr ? uniuno::binary_protocol::V2_SYNC_SEG_HAS_TMR_BIT : 0U) |
        (hasVirt ? uniuno::binary_protocol::V2_SYNC_SEG_HAS_VIRT_BIT : 0U) | (res & 0x0FU));
    if (hasVal) {
      const uint16_t v = static_cast<uint16_t>(analogVal);
      outBuf[pos++] = static_cast<uint8_t>(v & 0xFFU);
      outBuf[pos++] = static_cast<uint8_t>((v >> 8) & 0xFFU);
    }
    if (hasTmr) {
      outBuf[pos++] = static_cast<uint8_t>(timerSec & 0xFFU);
      outBuf[pos++] = static_cast<uint8_t>((timerSec >> 8) & 0xFFU);
    }
    if (hasVirt) {
      outBuf[pos++] = entry->nodeId;
      outBuf[pos++] = entry->remotePin;
    }
    ++segCount;
  }

  uint8_t nodeCount = 0U;
  if (auxNodes != nullptr) {
    for (int slot = 0; slot < MAX_AUX_NODES; ++slot) {
      const AuxNodeConfig* node = auxNodes->getNodeBySlot(slot);
      if (node == nullptr || !node->valid) continue;
      if (pos + uniuno::binary_protocol::V2_STATE_SYNC_NODE_SIZE > outBufSize) break;
      outBuf[pos++] = node->nodeId;
      outBuf[pos++] = static_cast<uint8_t>(
          (node->online ? uniuno::binary_protocol::V2_SYNC_NODE_ONLINE_BIT : 0U) |
          ((static_cast<uint8_t>(node->chipType) & 0x07U) << 4));
      outBuf[pos++] = node->pinCapacity;
      memcpy(outBuf + pos, node->mac, 6);
      pos += 6;
      ++nodeCount;
    }
  }

  outBuf[0] = uniuno::binary_protocol::OPCODE_V2_STATE_SYNC;
  outBuf[1] = segCount;
  outBuf[2] = nodeCount;
  return pos;
}
